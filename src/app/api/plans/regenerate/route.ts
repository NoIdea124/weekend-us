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

const TYPE_LABEL: Record<string, string> = {
  safe: '安全牌：基于双方高分活动类型的变体',
  explore: '探索牌：偏好匹配但从未尝试过的品类',
  surprise: '惊喜牌：跨品类推荐或当季限定体验',
};

export async function POST(request: Request) {
  const userId = getUserIdFromRequest(request);
  if (!userId) {
    return Response.json({ error: '未登录' }, { status: 401 });
  }

  const body = await request.json();
  const { plan_id } = body;

  if (!plan_id) {
    return Response.json({ error: '缺少 plan_id' }, { status: 400 });
  }

  const db = getDb();

  // Get the old plan
  const oldPlan = db.prepare('SELECT * FROM plans WHERE id = ?').get(plan_id) as Record<string, unknown> | undefined;
  if (!oldPlan) {
    return Response.json({ error: '方案不存在' }, { status: 404 });
  }

  const weeklyPlan = db.prepare('SELECT * FROM weekly_plans WHERE id = ?').get(oldPlan.weekly_plan_id) as Record<string, unknown>;
  const couple = db.prepare(
    'SELECT * FROM couples WHERE id = ? AND (user_a_id = ? OR user_b_id = ?)'
  ).get(weeklyPlan.couple_id, userId, userId) as Record<string, unknown> | undefined;

  if (!couple) {
    return Response.json({ error: '无权操作' }, { status: 403 });
  }

  // Don't allow regeneration if plan is locked
  if (weeklyPlan.status === 'locked') {
    return Response.json({ error: '方案已锁定，无法替换' }, { status: 400 });
  }

  const planType = oldPlan.type as string;
  const typeDesc = TYPE_LABEL[planType] || planType;
  const coupleId = couple.id as string;

  // Gather context
  const userA = db.prepare('SELECT * FROM users WHERE id = ?').get(couple.user_a_id) as Record<string, unknown>;
  const userB = db.prepare('SELECT * FROM users WHERE id = ?').get(couple.user_b_id) as Record<string, unknown>;
  const city = (userA.city as string) || (userB.city as string) || '北京';
  const address = (couple.address as string) || '';
  const budgetMin = couple.budget_min as number;
  const budgetMax = couple.budget_max as number;
  const radiusKm = couple.radius_km as number;
  const hasCar = couple.has_car as number;

  const userATags = db.prepare(
    'SELECT tag, weight FROM preference_tags WHERE couple_id = ? AND user_id = ? ORDER BY weight DESC'
  ).all(coupleId, couple.user_a_id) as { tag: string; weight: number }[];

  const userBTags = db.prepare(
    'SELECT tag, weight FROM preference_tags WHERE couple_id = ? AND user_id = ? ORDER BY weight DESC'
  ).all(coupleId, couple.user_b_id) as { tag: string; weight: number }[];

  // ===== Get coordinates + adcode =====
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

  // ===== Fetch real weather =====
  let weatherData: WeekendWeather | null = null;

  if (adcode) {
    const forecast = await fetchWeatherForecast(adcode);
    if (forecast) {
      weatherData = matchWeekendWeather(forecast);
    }
  }

  // ===== Search real POIs =====
  let poiPool: Record<string, AmapPOI[]> = {};
  if (lat && lng) {
    poiPool = await searchPOIPool(lng, lat, radiusKm, 5);
  }
  const hasPOIs = Object.values(poiPool).some(arr => arr.length > 0);

  let newPlanData;
  try {
    let prompt: string;
    if (hasPOIs) {
      const poiText = formatPOIPoolForPrompt(poiPool);
      const weatherText = weatherData ? `\n## 本周末天气\n${formatWeatherForPrompt(weatherData)}` : '';

      prompt = `你是 Weekend Us 的周末规划AI。请从以下【真实POI数据】中选择合适的地点，重新生成 1 个【${typeDesc}】类型的周末方案，替换掉不满意的旧方案。

## 旧方案（不满意，需替换，请选择不同的地点）
标题：${oldPlan.title}
副标题：${oldPlan.subtitle}

## 真实POI数据（来自高德地图，请直接使用名称和地址）

${poiText}
${weatherText}

## 情侣信息
- 城市：${city}
- ${userA.nickname} 偏好：${JSON.stringify(userATags)}
- ${userB.nickname} 偏好：${JSON.stringify(userBTags)}
- 预算：¥${budgetMin}-${budgetMax}
- 出行半径：${radiusKm}km
- 有车：${hasCar ? '是' : '否'}

## 要求
- 从上面的真实POI中选择地点，直接使用提供的 name、address、lng、lat 坐标
- 生成与旧方案不同的新方案
- 每天 2-4 个活动${weatherData ? '\n- weather 使用提供的真实天气数据' : ''}
- 每个活动必须包含 transport 字段${hasCar ? '，该情侣有车，给出驾车建议和停车信息' : '，该情侣没车，给出公共交通建议'}
- 严格输出 JSON 对象（不是数组），不加 markdown 标记：
{
  "type": "${planType}",
  "title": "方案标题（4-6字）",
  "subtitle": "副标题",
  "schedule": {
    "saturday": [
      { "time": "10:00-12:00", "activity": "活动描述", "poi": { "name": "POI名称", "address": "地址", "lng": 120.12, "lat": 30.29, "distance_km": 5, "rating": 4.5 }, "transport": "${hasCar ? '驾车约15分钟，B1停车场' : '地铁x号线到xx站'}", "tags": ["标签"] }
    ],
    "sunday": [...]
  },
  "budget_min": ${budgetMin},
  "budget_max": ${budgetMax},
  "weather": { "saturday": {...}, "sunday": {...} },
  "match_score_a": 85,
  "match_score_b": 80,
  "ai_reasoning": "推荐理由"
}`;
    } else {
      prompt = `你是 Weekend Us 的周末规划AI。请为一对情侣重新生成 1 个【${typeDesc}】类型的周末方案，替换掉他们不满意的旧方案。

## 旧方案（不满意，需替换）
标题：${oldPlan.title}
副标题：${oldPlan.subtitle}

## 输入信息
- 城市：${city}
- 常驻地址：${address || '未设置'}
- ${userA.nickname} 偏好：${JSON.stringify(userATags)}
- ${userB.nickname} 偏好：${JSON.stringify(userBTags)}
- 预算：¥${budgetMin}-${budgetMax}
- 出行半径：${radiusKm}km
- 有车：${hasCar ? '是' : '否'}

## 要求
- 生成一个与旧方案不同的新方案
- POI 必须是${city}真实存在的商户/景点，给出具体店名和地址
- 每个活动必须包含 transport 字段${hasCar ? '，该情侣有车，给出驾车建议和停车信息' : '，该情侣没车，给出公共交通建议'}
- 严格输出 JSON 对象（不是数组），不加 markdown 标记：
{
  "type": "${planType}",
  "title": "方案标题（4-6字）",
  "subtitle": "副标题",
  "schedule": {
    "saturday": [
      { "time": "10:00-12:00", "activity": "活动描述", "poi": { "name": "真实店名", "address": "具体地址", "distance_km": 5, "rating": 4.5 }, "transport": "${hasCar ? '驾车约10分钟，可停地下车库' : '公交xx路到xx站'}", "tags": ["标签"] }
    ],
    "sunday": [...]
  },
  "budget_min": ${budgetMin},
  "budget_max": ${budgetMax},
  "weather": {
    "saturday": { "condition": "晴", "temp_high": 26, "temp_low": 18 },
    "sunday": { "condition": "多云", "temp_high": 24, "temp_low": 17 }
  },
  "match_score_a": 85,
  "match_score_b": 80,
  "ai_reasoning": "推荐理由"
}`;
    }

    const response = await chatCompletion([
      { role: 'system', content: hasPOIs
        ? '你是专业的周末规划AI。你会收到来自高德地图的真实POI数据，请从中选择合适的地点来编排方案。输出严格JSON对象，不加markdown标记。'
        : '你是专业的周末规划AI，熟悉中国各城市的真实商户和景点。输出严格JSON对象，不加markdown标记。'
      },
      { role: 'user', content: prompt },
    ]);

    const jsonMatch = response.match(/\{[\s\S]*\}/);
    newPlanData = jsonMatch ? JSON.parse(jsonMatch[0]) : JSON.parse(response);
  } catch {
    // Fallback: pick from POI pool if available
    const pick = (label: string, idx: number) => {
      const pois = poiPool[label] || [];
      return pois[idx] ? { name: pois[idx].name, address: pois[idx].address, distance_km: pois[idx].distance_km, rating: pois[idx].rating } : { name: '待推荐', address: city, distance_km: 5, rating: 4.5 };
    };

    newPlanData = {
      type: planType,
      title: planType === 'safe' ? '悠闲周末' : planType === 'explore' ? '新鲜探索' : '周末惊喜',
      subtitle: '为你们重新推荐的方案',
      schedule: {
        saturday: [
          { time: '10:00-12:00', activity: '上午活动', poi: pick('户外景点', 0), tags: ['休闲'] },
          { time: '14:00-16:00', activity: '下午活动', poi: pick('咖啡厅', 0), tags: ['体验'] },
        ],
        sunday: [
          { time: '10:00-12:00', activity: '周日活动', poi: pick('餐厅', 0), tags: ['放松'] },
        ],
      },
      budget_min: budgetMin,
      budget_max: budgetMax,
      weather: weatherData || { saturday: { condition: '晴', temp_high: 26, temp_low: 18 }, sunday: { condition: '多云', temp_high: 24, temp_low: 17 } },
      match_score_a: 80,
      match_score_b: 80,
      ai_reasoning: '重新生成的方案，请等待 AI 更新。',
    };
  }

  // Force real weather
  if (weatherData) {
    newPlanData.weather = weatherData;
  }

  // Correct POI coordinates from pool
  if (hasPOIs) {
    const allPois = Object.values(poiPool).flat();
    correctPOICoordinates(newPlanData.schedule, allPois, city);
  }

  // Delete old plan's votes
  db.prepare('DELETE FROM votes WHERE plan_id = ?').run(plan_id);

  // Delete old plan
  db.prepare('DELETE FROM plans WHERE id = ?').run(plan_id);

  // Insert new plan
  const newPlanId = uuid();
  db.prepare(
    'INSERT INTO plans (id, weekly_plan_id, type, title, subtitle, schedule, budget_min, budget_max, weather, match_score_a, match_score_b, ai_reasoning) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    newPlanId,
    weeklyPlan.id,
    newPlanData.type || planType,
    newPlanData.title,
    newPlanData.subtitle,
    JSON.stringify(newPlanData.schedule),
    newPlanData.budget_min,
    newPlanData.budget_max,
    JSON.stringify(newPlanData.weather),
    newPlanData.match_score_a,
    newPlanData.match_score_b,
    newPlanData.ai_reasoning
  );

  // Also clear partner's vote on the OTHER plans for this week
  const otherPlans = db.prepare(
    'SELECT id FROM plans WHERE weekly_plan_id = ? AND id != ?'
  ).all(weeklyPlan.id, newPlanId) as { id: string }[];

  const partnerId = couple.user_a_id === userId ? couple.user_b_id : couple.user_a_id;
  for (const p of otherPlans) {
    db.prepare('DELETE FROM votes WHERE plan_id = ? AND user_id = ?').run(p.id, partnerId);
  }

  // Reset weekly plan status if it was in negotiation
  if (weeklyPlan.status === 'negotiation') {
    db.prepare('UPDATE weekly_plans SET status = ? WHERE id = ?').run('pending', weeklyPlan.id);
  }

  // Return the new plan
  const newPlan = db.prepare('SELECT * FROM plans WHERE id = ?').get(newPlanId);

  return Response.json({ success: true, new_plan: newPlan });
}

// Match DeepSeek-generated POI names back to the real Amap POI pool and correct coordinates.
function correctPOICoordinates(
  schedule: { saturday?: { poi?: Record<string, unknown> }[]; sunday?: { poi?: Record<string, unknown> }[] },
  allPois: AmapPOI[],
  _city: string,
) {
  const days = [schedule.saturday, schedule.sunday].filter(Boolean);
  for (const items of days) {
    if (!items) continue;
    for (const item of items) {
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
}
