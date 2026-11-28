export type TabId =
  | 'hub'
  | 'doing-the-work'
  | 'retrospective'
  | 'jarla-time'
  | 'household'
  | 'settings';

export interface AppSettings {
  partnerA: string;
  partnerB: string;
  sprintAnchorDate: string;
  sprintLengthDays: number;
  sprintsPerBlock: number;
  defaultQuota: number;
  palletCleanserQuota: number;
  monthlyVetoes: number;
  calendarId: string;
  sheetId: string;
  noiseKeywords: string[];
  autoSyncEnabled: boolean;
  autoSyncIntervalMinutes: number;
  autoStampMarkers: boolean;
  autoStampSprintsAhead: number;
  autoWritebackSheet: boolean;
  lastCalendarSync: string;
  lastSheetSync: string;
  lastSheetPush: string;
  lastAutoRun: string;
  lastAutoSummary: string;
  lastAutoError: string;
}

export interface OAuthStatus {
  mode: 'service_account' | 'oauth' | 'none';
  configured: boolean;
  connected: boolean;
  email: string;
  redirectUri: string;
}

export interface Sprint {
  code: string;
  block_num: number;
  sprint_num: number;
  start_date: string;
  end_date: string;
  week_a_start: string;
  week_b_start: string;
  sprint_type: 'regular' | 'pallet_cleanser';
  quota_target: number;
  theme: string;
  notes: string;
  vetoes_james_used: number;
  vetoes_carla_used: number;
  is_current?: boolean;
  current_week?: 'A' | 'B' | null;
  confirmed_outings: number;
  quota_completed: number;
  highlights_count: number;
  scheduled_candidates: number;
}

export interface CalendarEvent {
  id: string;
  summary: string;
  description: string;
  location: string;
  start_time: string;
  end_time: string;
  all_day: number;
  color_id: string;
  recurring_event_id: string;
  event_category:
    | 'jarla_time'
    | 'doing_the_work'
    | 'sprint_marker'
    | 'outing_candidate'
    | 'walk'
    | 'office'
    | 'fitness'
    | 'errand'
    | 'solo_hint'
    | 'other';
  is_routine_noise: number;
  html_link: string;
  source: string;
  outing_id?: string | null;
  triage_status?: 'confirmed' | 'skipped' | 'solo' | null;
  triage_outing_type?: string | null;
  triage_counts_quota?: number | null;
  triage_is_highlight?: number | null;
  triage_highlight_note?: string | null;
  triage_vibe?: string | null;
  triage_activity_id?: string | null;
}

export interface OutingLog {
  id: string;
  calendar_event_id: string | null;
  title: string;
  date: string;
  sprint_code: string;
  status: 'confirmed' | 'skipped' | 'solo';
  outing_type: 'date' | 'jarla_time' | 'friend_swap' | 'at_home' | 'trip';
  counts_toward_quota: number;
  is_highlight: number;
  highlight_note: string;
  vibe: string;
  location: string;
  activity_bank_item_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface AgendaTopic {
  id: string;
  text: string;
  owner: 'james' | 'carla' | 'both';
  discussed: boolean;
}

export interface ActionItem {
  id: string;
  text: string;
  owner: 'james' | 'carla' | 'both';
  done: boolean;
}

export interface WorkSession {
  id: string;
  date: string;
  sprint_code: string;
  status: 'in_progress' | 'completed';
  james_mood: number;
  james_note: string;
  carla_mood: number;
  carla_note: string;
  agenda_topics: AgendaTopic[];
  went_well: string;
  could_improve: string;
  action_items: ActionItem[];
  next_sprint_plan: string;
  calendar_event_id: string;
  created_at: string;
  updated_at: string;
}

export interface ActivityItem {
  id: string;
  title: string;
  category: 'Outdoorsy' | 'At Homey' | 'Datesy' | 'Foody';
  owner_lean: 'both' | 'james' | 'carla';
  times_done: number;
  last_done_date: string;
  notes: string;
  is_vetoed: number;
  vetoed_by: string;
}

export interface ViewingItem {
  id: string;
  title: string;
  status: 'backlog' | 'watching' | 'finished';
  picked_by: string;
  notes: string;
}

export interface FreezerItem {
  id: string;
  item: string;
  quantity_note: string;
  in_stock: number;
}

export interface PurchaseItem {
  id: string;
  item: string;
  priority: 'low' | 'medium' | 'high';
  status: 'wishlist' | 'planned' | 'bought';
  notes: string;
}

export interface TeaItem {
  id: string;
  name: string;
  tea_type: string;
  delivery_method: string;
  caffeine: string;
  flavor_profile: string;
  rating: number;
  notes: string;
}

export interface BootstrapData {
  today: string;
  settings: AppSettings;
  oauth: OAuthStatus;
  sprints: Sprint[];
  currentSprint: Sprint;
  activities: ActivityItem[];
  viewing: ViewingItem[];
  freezer: FreezerItem[];
  purchases: PurchaseItem[];
  teas: TeaItem[];
  sessions: WorkSession[];
  upcomingAnchors: CalendarEvent[];
  recentHighlights: OutingLog[];
  totalConfirmedOutings: number;
}

export interface RetroPayload {
  range: { start: string; end: string };
  candidates: CalendarEvent[];
  routineHidden: CalendarEvent[];
  manualOutings: OutingLog[];
  stats: {
    totalCandidates: number;
    pendingCount: number;
    confirmedCount: number;
    quotaCount: number;
    highlightsCount: number;
    routineHiddenCount: number;
    sprintsCovered: string[];
  };
}
