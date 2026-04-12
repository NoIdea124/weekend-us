-- Weekend Us MVP Database Schema

-- 用户表
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    phone TEXT UNIQUE NOT NULL,
    nickname TEXT NOT NULL,
    avatar_url TEXT,
    city TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

-- 情侣绑定表
CREATE TABLE IF NOT EXISTS couples (
    id TEXT PRIMARY KEY,
    user_a_id TEXT REFERENCES users(id),
    user_b_id TEXT REFERENCES users(id),
    status TEXT DEFAULT 'active',
    address TEXT,
    budget_min INTEGER DEFAULT 300,
    budget_max INTEGER DEFAULT 500,
    radius_km INTEGER DEFAULT 10,
    push_day TEXT DEFAULT 'wednesday',
    push_time TEXT DEFAULT '20:00',
    has_car INTEGER DEFAULT 0,
    latitude REAL,
    longitude REAL,
    adcode TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    UNIQUE(user_a_id, user_b_id)
);

-- 偏好标签表
CREATE TABLE IF NOT EXISTS preference_tags (
    id TEXT PRIMARY KEY,
    couple_id TEXT REFERENCES couples(id),
    user_id TEXT REFERENCES users(id),
    tag TEXT NOT NULL,
    weight REAL DEFAULT 0.5,
    source TEXT DEFAULT 'onboarding',
    updated_at TEXT DEFAULT (datetime('now'))
);

-- 互评记录表
CREATE TABLE IF NOT EXISTS partner_profiles (
    id TEXT PRIMARY KEY,
    couple_id TEXT REFERENCES couples(id),
    profiler_id TEXT REFERENCES users(id),
    profilee_id TEXT REFERENCES users(id),
    question_key TEXT NOT NULL,
    answer_key TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
);

-- 周方案批次表
CREATE TABLE IF NOT EXISTS weekly_plans (
    id TEXT PRIMARY KEY,
    couple_id TEXT REFERENCES couples(id),
    week_label TEXT NOT NULL,
    status TEXT DEFAULT 'pending',
    locked_plan_id TEXT,
    generated_at TEXT,
    lock_deadline TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

-- 单个方案表
CREATE TABLE IF NOT EXISTS plans (
    id TEXT PRIMARY KEY,
    weekly_plan_id TEXT REFERENCES weekly_plans(id),
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    subtitle TEXT,
    schedule TEXT,
    budget_min INTEGER,
    budget_max INTEGER,
    weather TEXT,
    match_score_a INTEGER,
    match_score_b INTEGER,
    ai_reasoning TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

-- 投票表
CREATE TABLE IF NOT EXISTS votes (
    id TEXT PRIMARY KEY,
    plan_id TEXT REFERENCES plans(id),
    user_id TEXT REFERENCES users(id),
    vote TEXT NOT NULL,
    voted_at TEXT DEFAULT (datetime('now')),
    UNIQUE(plan_id, user_id)
);

-- 协商记录表
CREATE TABLE IF NOT EXISTS negotiations (
    id TEXT PRIMARY KEY,
    weekly_plan_id TEXT REFERENCES weekly_plans(id),
    round INTEGER DEFAULT 1,
    ai_suggestion TEXT,
    merged_plan_id TEXT REFERENCES plans(id),
    outcome TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

-- 让步追踪表
CREATE TABLE IF NOT EXISTS concession_log (
    id TEXT PRIMARY KEY,
    couple_id TEXT REFERENCES couples(id),
    week_label TEXT NOT NULL,
    conceded_by TEXT REFERENCES users(id),
    reason TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

-- 周末回顾表
CREATE TABLE IF NOT EXISTS reviews (
    id TEXT PRIMARY KEY,
    weekly_plan_id TEXT REFERENCES weekly_plans(id),
    user_id TEXT REFERENCES users(id),
    overall_score INTEGER CHECK (overall_score BETWEEN 1 AND 5),
    best_moments TEXT,
    one_liner TEXT,
    revisit_intent TEXT,
    photos TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

-- 产品反馈表
CREATE TABLE IF NOT EXISTS product_feedback (
    id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(id),
    content TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
);

-- 默契报告缓存表
CREATE TABLE IF NOT EXISTS compatibility_reports (
    id TEXT PRIMARY KEY,
    couple_id TEXT REFERENCES couples(id),
    compatibility_score INTEGER,
    shared_interests TEXT,
    complementary TEXT,
    suggestion TEXT,
    fun_fact TEXT,
    generated_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- 心愿清单表
CREATE TABLE IF NOT EXISTS wishlist (
    id TEXT PRIMARY KEY,
    couple_id TEXT REFERENCES couples(id),
    user_id TEXT REFERENCES users(id),
    poi_name TEXT NOT NULL,
    poi_address TEXT,
    poi_lng REAL,
    poi_lat REAL,
    poi_rating REAL,
    note TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);
