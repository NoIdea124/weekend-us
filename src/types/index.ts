// ============ User & Couple ============

export interface User {
  id: string;
  phone: string;
  nickname: string;
  avatar_url: string | null;
  city: string | null;
  created_at: string;
}

export interface Couple {
  id: string;
  user_a_id: string;
  user_b_id: string;
  status: 'active' | 'dissolved';
  address: string | null;
  budget_min: number;
  budget_max: number;
  radius_km: number;
  push_day: string;
  push_time: string;
  has_car: boolean;
  latitude: number | null;
  longitude: number | null;
  adcode: string | null;
  created_at: string;
}

// ============ Preference ============

export interface PreferenceTag {
  id: string;
  couple_id: string;
  user_id: string;
  tag: string;
  weight: number;
  source: 'onboarding' | 'feedback' | 'implicit';
  updated_at: string;
}

export interface PartnerProfile {
  id: string;
  couple_id: string;
  profiler_id: string;
  profilee_id: string;
  question_key: string;
  answer_key: string;
  created_at: string;
}

// ============ Plan ============

export interface WeeklyPlan {
  id: string;
  couple_id: string;
  week_label: string;
  status: 'pending' | 'voted' | 'locked' | 'completed';
  locked_plan_id: string | null;
  generated_at: string | null;
  lock_deadline: string | null;
  created_at: string;
}

export interface ScheduleItem {
  time: string;
  activity: string;
  poi?: {
    name: string;
    address?: string;
    distance_km: number;
    rating: number;
    lng?: number;
    lat?: number;
  };
  transport?: string;
  tags: string[];
}

export interface PlanSchedule {
  saturday: ScheduleItem[];
  sunday: ScheduleItem[];
}

export interface WeatherInfo {
  condition: string;
  temp_high: number;
  temp_low: number;
}

export interface Plan {
  id: string;
  weekly_plan_id: string;
  type: 'safe' | 'explore' | 'surprise';
  title: string;
  subtitle: string;
  schedule: PlanSchedule;
  budget_min: number;
  budget_max: number;
  weather: {
    saturday: WeatherInfo;
    sunday: WeatherInfo;
  };
  match_score_a: number;
  match_score_b: number;
  ai_reasoning: string;
  created_at: string;
}

// ============ Vote ============

export type VoteChoice = 'love' | 'okay' | 'pass';

export interface Vote {
  id: string;
  plan_id: string;
  user_id: string;
  vote: VoteChoice;
  voted_at: string;
}

// ============ Negotiation ============

export interface Negotiation {
  id: string;
  weekly_plan_id: string;
  round: number;
  ai_suggestion: string;
  merged_plan_id: string | null;
  outcome: 'accepted' | 'rejected' | 'regenerated' | null;
  created_at: string;
}

export interface ConcessionLog {
  id: string;
  couple_id: string;
  week_label: string;
  conceded_by: string;
  reason: string;
  created_at: string;
}

// ============ Review ============

export type RevisitIntent = 'yes' | 'similar' | 'no';

export interface Review {
  id: string;
  weekly_plan_id: string;
  user_id: string;
  overall_score: number;
  best_moments: string[];
  one_liner: string | null;
  revisit_intent: RevisitIntent | null;
  created_at: string;
}

// ============ Onboarding ============

export interface SwipeCard {
  id: string;
  title: string;
  emoji: string;
  tags: string[];
  image?: string;
}

export interface PartnerQuestion {
  key: string;
  question: string;
  options: { key: string; label: string }[];
}

// ============ API Response ============

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}
