import type {
  ActivityItem,
  AppSettings,
  BootstrapData,
  CalendarEvent,
  FreezerItem,
  OAuthStatus,
  OutingLog,
  PurchaseItem,
  RetroPayload,
  Sprint,
  TeaItem,
  ViewingItem,
  WorkSession,
} from './types';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || 'Request failed');
  }
  return res.json() as Promise<T>;
}

export const api = {
  bootstrap: () => request<BootstrapData>('/api/bootstrap'),

  getCalendar: (start: string, end: string, includeNoise = false) =>
    request<{ events: CalendarEvent[] }>(
      `/api/calendar?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}&includeNoise=${includeNoise}`
    ),

  createCalendarEvent: (payload: {
    summary: string;
    description?: string;
    location?: string;
    startTime: string;
    endTime: string;
    colorId?: string;
  }) =>
    request<{ id: string; htmlLink: string; syncedToGoogle: boolean }>(
      '/api/calendar/events',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  createSprintMarkers: (count = 4) =>
    request<{ created: string[] }>('/api/calendar/sprint-markers', {
      method: 'POST',
      body: JSON.stringify({ count }),
    }),

  getRetro: (start: string, end: string) =>
    request<RetroPayload>(
      `/api/retro?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`
    ),

  triageOuting: (payload: {
    calendarEventId: string;
    title: string;
    date: string;
    status: 'confirmed' | 'skipped' | 'solo';
    outingType?: string;
    countsTowardQuota?: boolean;
    isHighlight?: boolean;
    highlightNote?: string;
    vibe?: string;
    location?: string;
    activityBankItemId?: string | null;
  }) =>
    request<{ outing: OutingLog }>('/api/outings/triage', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  addMissingOuting: (payload: {
    title: string;
    date: string;
    outingType?: string;
    countsTowardQuota?: boolean;
    isHighlight?: boolean;
    highlightNote?: string;
    vibe?: string;
    location?: string;
    activityBankItemId?: string | null;
  }) =>
    request<{ outing: OutingLog }>('/api/outings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getOutings: (opts?: { highlightsOnly?: boolean; sprint?: string }) => {
    const q = new URLSearchParams();
    if (opts?.highlightsOnly) q.set('highlightsOnly', 'true');
    if (opts?.sprint) q.set('sprint', opts.sprint);
    return request<{ outings: OutingLog[] }>(`/api/outings?${q.toString()}`);
  },

  updateOuting: (id: string, patch: Record<string, unknown>) =>
    request<{ outing: OutingLog }>(`/api/outings/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deleteOuting: (id: string) =>
    request<{ ok: boolean }>(`/api/outings/${id}`, { method: 'DELETE' }),

  updateSprint: (code: string, patch: Partial<Sprint>) =>
    request<{ sprints: Sprint[] }>(`/api/sprints/${encodeURIComponent(code)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  createSession: (payload?: { date?: string; sprint_code?: string }) =>
    request<{ session: WorkSession }>('/api/sessions', {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),

  updateSession: (id: string, patch: Partial<WorkSession>) =>
    request<{ session: WorkSession }>(`/api/sessions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deleteSession: (id: string) =>
    request<{ ok: boolean }>(`/api/sessions/${id}`, { method: 'DELETE' }),

  addActivity: (payload: {
    title: string;
    category: ActivityItem['category'];
    owner_lean?: ActivityItem['owner_lean'];
    notes?: string;
  }) =>
    request<{ activity: ActivityItem }>('/api/activities', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateActivity: (id: string, patch: Partial<ActivityItem>) =>
    request<{ activity: ActivityItem }>(`/api/activities/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deleteActivity: (id: string) =>
    request<{ ok: boolean }>(`/api/activities/${id}`, { method: 'DELETE' }),

  addViewing: (payload: { title: string; picked_by?: string; notes?: string }) =>
    request<{ item: ViewingItem }>('/api/viewing', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateViewing: (id: string, patch: Partial<ViewingItem>) =>
    request<{ item: ViewingItem }>(`/api/viewing/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deleteViewing: (id: string) =>
    request<{ ok: boolean }>(`/api/viewing/${id}`, { method: 'DELETE' }),

  addFreezer: (payload: { item: string; quantity_note?: string }) =>
    request<{ item: FreezerItem }>('/api/household/freezer', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateFreezer: (id: string, patch: Partial<FreezerItem>) =>
    request<{ item: FreezerItem }>(`/api/household/freezer/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deleteFreezer: (id: string) =>
    request<{ ok: boolean }>(`/api/household/freezer/${id}`, { method: 'DELETE' }),

  addPurchase: (payload: { item: string; priority?: string; notes?: string }) =>
    request<{ item: PurchaseItem }>('/api/household/purchases', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updatePurchase: (id: string, patch: Partial<PurchaseItem>) =>
    request<{ item: PurchaseItem }>(`/api/household/purchases/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deletePurchase: (id: string) =>
    request<{ ok: boolean }>(`/api/household/purchases/${id}`, { method: 'DELETE' }),

  addTea: (payload: {
    name: string;
    tea_type?: string;
    delivery_method?: string;
    caffeine?: string;
    flavor_profile?: string;
    rating?: number;
    notes?: string;
  }) =>
    request<{ item: TeaItem }>('/api/household/teas', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteTea: (id: string) =>
    request<{ ok: boolean }>(`/api/household/teas/${id}`, { method: 'DELETE' }),

  updateSettings: (patch: Partial<AppSettings>) =>
    request<{ settings: AppSettings }>('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  disconnectGoogle: () =>
    request<{ oauth: OAuthStatus }>('/auth/google/disconnect', { method: 'POST' }),

  listGoogleCalendars: () =>
    request<{
      calendars: Array<{ id: string; summary: string; primary?: boolean }>;
    }>('/api/google/calendars'),

  syncCalendar: () =>
    request<{ synced: number; settings: AppSettings }>('/api/sync/calendar', {
      method: 'POST',
    }),

  syncSheet: () =>
    request<{
      activities: number;
      viewing: number;
      freezer: number;
      purchases: number;
      teas: number;
      settings: AppSettings;
    }>('/api/sync/sheet', { method: 'POST' }),

  pushSheet: (tabs?: string[]) =>
    request<{ pushed: string[]; skipped: boolean; settings?: AppSettings }>(
      '/api/sync/sheet/push',
      { method: 'POST', body: tabs ? JSON.stringify(tabs) : undefined }
    ),

  runAutomation: () =>
    request<{ skipped: boolean; summary?: string; error?: string; settings: AppSettings }>(
      '/api/automation/run',
      { method: 'POST' }
    ),

  attachJarlaTime: (activityTitle: string, note = '') =>
    request<{ eventId: string; date: string; description: string; syncedToGoogle: boolean }>(
      '/api/calendar/attach-jarla-time',
      { method: 'POST', body: JSON.stringify({ activityTitle, note }) }
    ),

  syncDtwAgenda: (sessionId: string) =>
    request<{ eventId: string; date: string; description: string; syncedToGoogle: boolean }>(
      '/api/calendar/sync-dtw-agenda',
      { method: 'POST', body: JSON.stringify({ sessionId }) }
    ),
};
