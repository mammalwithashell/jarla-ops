import {
  Ban,
  CalendarPlus,
  Dices,
  Film,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { api } from '../api';
import type { ActivityItem, BootstrapData, ViewingItem } from '../types';

interface JarlaTimeViewProps {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onOpenSchedule: (defaultTitle?: string, defaultDate?: string) => void;
  onNotify: (msg: string) => void;
}

const CATEGORIES = ['All', 'Datesy', 'Outdoorsy', 'At Homey', 'Foody'] as const;

const CAT_BADGE: Record<string, string> = {
  Datesy: 'bg-ochre-soft text-ochre',
  Outdoorsy: 'bg-sage-soft text-sage',
  'At Homey': 'bg-indigo-soft text-indigo-ink',
  Foody: 'bg-terracotta-soft text-terracotta',
};

export function JarlaTimeView({
  data,
  onRefresh,
  onOpenSchedule,
  onNotify,
}: JarlaTimeViewProps) {
  const [section, setSection] = useState<'activities' | 'viewing'>('activities');
  const [catFilter, setCatFilter] = useState<(typeof CATEGORIES)[number]>('All');
  const [leanFilter, setLeanFilter] = useState<'all' | 'both' | 'james' | 'carla'>('all');
  const [freshOnly, setFreshOnly] = useState(false);
  const [query, setQuery] = useState('');

  const [picked, setPicked] = useState<ActivityItem | null>(null);
  const [pickedShow, setPickedShow] = useState<ViewingItem | null>(null);

  const [newActTitle, setNewActTitle] = useState('');
  const [newActCat, setNewActCat] = useState<ActivityItem['category']>('Datesy');
  const [newShowTitle, setNewShowTitle] = useState('');

  const filteredActivities = data.activities.filter((a) => {
    if (catFilter !== 'All' && a.category !== catFilter) return false;
    if (leanFilter !== 'all' && a.owner_lean !== leanFilter) return false;
    if (freshOnly && a.times_done > 0) return false;
    if (query.trim() && !a.title.toLowerCase().includes(query.toLowerCase())) return false;
    return true;
  });

  function spinActivity(specificCategory?: ActivityItem['category']) {
    const pool = data.activities.filter((a) => {
      if (a.is_vetoed) return false;
      if (specificCategory && a.category !== specificCategory) return false;
      if (!specificCategory && catFilter !== 'All' && a.category !== catFilter) return false;
      if (leanFilter !== 'all' && a.owner_lean !== leanFilter) return false;
      return true;
    });
    if (pool.length === 0) {
      onNotify('No eligible activities match those filters');
      return;
    }
    const candidates = pool.length > 1 && picked ? pool.filter((p) => p.id !== picked.id) : pool;
    setPicked(candidates[Math.floor(Math.random() * candidates.length)]);
  }

  function spinShow() {
    const pool = data.viewing.filter((v) => v.status !== 'finished');
    if (pool.length === 0) {
      onNotify('All shows in your backlog are finished!');
      return;
    }
    setPickedShow(pool[Math.floor(Math.random() * pool.length)]);
    setSection('viewing');
  }

  async function handleVeto(act: ActivityItem, who: 'james' | 'carla') {
    const sprint = data.currentSprint;
    const used = who === 'james' ? sprint.vetoes_james_used : sprint.vetoes_carla_used;
    if (used >= data.settings.monthlyVetoes) {
      onNotify(
        `${who === 'james' ? data.settings.partnerA : data.settings.partnerB} has no vetoes left this sprint`
      );
      return;
    }
    await api.updateActivity(act.id, { is_vetoed: 1, vetoed_by: who });
    await api.updateSprint(
      sprint.code,
      who === 'james'
        ? { vetoes_james_used: used + 1 }
        : { vetoes_carla_used: used + 1 }
    );
    await onRefresh();
    if (picked?.id === act.id) spinActivity();
    onNotify(
      `Vetoed "${act.title}" (${who === 'james' ? data.settings.partnerA : data.settings.partnerB})`
    );
  }

  async function handleAddActivity(e: React.FormEvent) {
    e.preventDefault();
    if (!newActTitle.trim()) return;
    await api.addActivity({ title: newActTitle.trim(), category: newActCat });
    setNewActTitle('');
    await onRefresh();
    onNotify(`Added "${newActTitle.trim()}" to Activity Bank`);
  }

  async function handleAddViewing(e: React.FormEvent) {
    e.preventDefault();
    if (!newShowTitle.trim()) return;
    await api.addViewing({ title: newShowTitle.trim() });
    setNewShowTitle('');
    await onRefresh();
    onNotify(`Added "${newShowTitle.trim()}" to Viewing Backlog`);
  }

  async function cycleShowStatus(v: ViewingItem) {
    const order: ViewingItem['status'][] = ['backlog', 'watching', 'finished'];
    const next = order[(order.indexOf(v.status) + 1) % order.length];
    await api.updateViewing(v.id, { status: next });
    await onRefresh();
  }

  const nextJarlaTime = data.upcomingAnchors.find((e) => e.event_category === 'jarla_time');
  const defaultSchedDate = nextJarlaTime ? nextJarlaTime.start_time.slice(0, 10) : data.today;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <div className="font-mono text-[11px] uppercase tracking-wider text-terracotta font-semibold">
            Jarla Sheet · {data.activities.length} Outings &amp; {data.viewing.length} Shows
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold mt-0.5">Jarla Time Picker</h1>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] font-semibold">
          <span className="px-2.5 py-1 rounded-full bg-indigo-soft text-indigo-ink">
            {data.settings.partnerA}:{' '}
            {data.settings.monthlyVetoes - data.currentSprint.vetoes_james_used}/
            {data.settings.monthlyVetoes} vetoes
          </span>
          <span className="px-2.5 py-1 rounded-full bg-plum-soft text-plum">
            {data.settings.partnerB}:{' '}
            {data.settings.monthlyVetoes - data.currentSprint.vetoes_carla_used}/
            {data.settings.monthlyVetoes} vetoes
          </span>
        </div>
      </div>

      {/* Tactile Mobile-First Spin Card */}
      <section className="bg-parchment border border-stone rounded-3xl p-4 sm:p-5 shadow-xs space-y-4">
        <div className="bg-linen border border-stone rounded-2xl p-4 min-h-[124px] flex flex-col justify-center">
          {picked ? (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                    CAT_BADGE[picked.category] || 'bg-sand text-umber'
                  }`}
                >
                  {picked.category}
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-parchment text-umber border border-stone">
                  {picked.owner_lean === 'both'
                    ? 'Common Ground'
                    : picked.owner_lean === 'james'
                      ? `${data.settings.partnerA} lean`
                      : `${data.settings.partnerB} lean`}
                </span>
              </div>
              <div className="font-display text-2xl font-semibold leading-tight">
                {picked.title}
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const res = await api.attachJarlaTime(picked.title);
                      await onRefresh();
                      onNotify(
                        `Attached "${picked.title}" to Jarla Time (${res.date})${res.syncedToGoogle ? ' on Google Calendar' : ''}`
                      );
                    } catch (err) {
                      onNotify(err instanceof Error ? err.message : 'No upcoming Jarla Time found');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-terracotta text-parchment text-xs font-semibold cursor-pointer"
                >
                  <CalendarPlus size={14} />
                  Attach to Jarla Time
                </button>
                <button
                  type="button"
                  onClick={() => onOpenSchedule(picked.title, defaultSchedDate)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-parchment border border-stone-strong text-xs font-semibold text-espresso cursor-pointer"
                >
                  New Event
                </button>
                <button
                  type="button"
                  onClick={() => handleVeto(picked, 'james')}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-parchment border border-stone-strong text-xs font-semibold text-umber cursor-pointer"
                >
                  <Ban size={13} />
                  {data.settings.partnerA} Veto
                </button>
                <button
                  type="button"
                  onClick={() => handleVeto(picked, 'carla')}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-parchment border border-stone-strong text-xs font-semibold text-umber cursor-pointer"
                >
                  <Ban size={13} />
                  {data.settings.partnerB} Veto
                </button>
              </div>
            </div>
          ) : (
            <div className="text-center py-2 space-y-1">
              <Dices size={24} className="mx-auto text-terracotta" />
              <div className="font-display text-lg font-semibold">
                What&apos;s tonight&apos;s move?
              </div>
              <p className="text-xs text-umber">
                Tap a vibe below to pull from your Jarla Sheet.
              </p>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          <button
            type="button"
            onClick={() => spinActivity()}
            className="col-span-2 sm:col-span-1 py-3 rounded-xl bg-terracotta text-parchment text-xs font-semibold inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition cursor-pointer"
          >
            <Dices size={15} />
            Surprise Us
          </button>
          <button
            type="button"
            onClick={() => spinActivity('Datesy')}
            className="py-2.5 rounded-xl bg-linen border border-stone text-xs font-semibold text-espresso active:scale-[0.98] transition cursor-pointer"
          >
            Datesy
          </button>
          <button
            type="button"
            onClick={() => spinActivity('At Homey')}
            className="py-2.5 rounded-xl bg-linen border border-stone text-xs font-semibold text-espresso active:scale-[0.98] transition cursor-pointer"
          >
            At Homey
          </button>
          <button
            type="button"
            onClick={() => spinActivity('Outdoorsy')}
            className="py-2.5 rounded-xl bg-linen border border-stone text-xs font-semibold text-espresso active:scale-[0.98] transition cursor-pointer"
          >
            Outdoorsy
          </button>
          <button
            type="button"
            onClick={spinShow}
            className="py-2.5 rounded-xl bg-indigo-soft text-indigo-ink text-xs font-semibold inline-flex items-center justify-center gap-1 active:scale-[0.98] transition cursor-pointer"
          >
            <Film size={14} />
            Pick Show
          </button>
        </div>
      </section>

      {/* Mobile Section Toggle */}
      <div className="grid grid-cols-2 p-1 rounded-2xl bg-sand border border-stone lg:hidden">
        <button
          type="button"
          onClick={() => setSection('activities')}
          className={`py-2.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
            section === 'activities' ? 'bg-parchment text-espresso shadow-xs' : 'text-umber'
          }`}
        >
          Activity Bank ({data.activities.length})
        </button>
        <button
          type="button"
          onClick={() => setSection('viewing')}
          className={`py-2.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
            section === 'viewing' ? 'bg-parchment text-espresso shadow-xs' : 'text-umber'
          }`}
        >
          Viewing Backlog ({data.viewing.length})
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Activity Bank */}
        <section
          className={`lg:col-span-8 bg-parchment border border-stone rounded-2xl p-4 space-y-3.5 ${
            section === 'viewing' ? 'hidden lg:block' : ''
          }`}
        >
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCatFilter(c)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border cursor-pointer ${
                  catFilter === c
                    ? 'bg-espresso text-parchment border-espresso'
                    : 'bg-linen text-umber border-stone'
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 items-center">
            <div className="relative flex-1 min-w-[160px]">
              <Search
                size={15}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-taupe"
              />
              <input
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-stone-strong text-xs sm:text-sm"
                placeholder="Search ideas..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <select
              aria-label="Preference lean"
              className="px-3 py-2 rounded-xl bg-white border border-stone-strong text-xs font-semibold"
              value={leanFilter}
              onChange={(e) =>
                setLeanFilter(e.target.value as 'all' | 'both' | 'james' | 'carla')
              }
            >
              <option value="all">All Vibes</option>
              <option value="both">Common Ground</option>
              <option value="james">{data.settings.partnerA} Lean</option>
              <option value="carla">{data.settings.partnerB} Lean</option>
            </select>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-umber cursor-pointer">
              <input
                type="checkbox"
                className="w-4 h-4 accent-terracotta"
                checked={freshOnly}
                onChange={(e) => setFreshOnly(e.target.checked)}
              />
              Untried
            </label>
          </div>

          {/* Add new activity */}
          <form
            onSubmit={handleAddActivity}
            className="flex gap-2 pb-3 border-b border-stone"
          >
            <input
              className="flex-1 px-3 py-2 rounded-xl bg-white border border-stone-strong text-xs sm:text-sm"
              placeholder="Add new idea to Jarla Sheet..."
              value={newActTitle}
              onChange={(e) => setNewActTitle(e.target.value)}
            />
            <select
              className="px-2.5 py-2 rounded-xl bg-white border border-stone-strong text-xs font-semibold"
              value={newActCat}
              onChange={(e) => setNewActCat(e.target.value as ActivityItem['category'])}
            >
              <option value="Datesy">Datesy</option>
              <option value="Outdoorsy">Outdoorsy</option>
              <option value="At Homey">At Homey</option>
              <option value="Foody">Foody</option>
            </select>
            <button
              type="submit"
              className="px-3 py-2 rounded-xl bg-terracotta text-parchment text-xs font-semibold cursor-pointer"
              aria-label="Add activity"
            >
              <Plus size={16} />
            </button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {filteredActivities.map((act) => (
              <div
                key={act.id}
                className={`p-3 rounded-xl bg-linen border border-stone flex items-center justify-between gap-2 ${
                  act.is_vetoed ? 'opacity-50' : ''
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 mb-0.5">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        CAT_BADGE[act.category] || 'bg-sand text-umber'
                      }`}
                    >
                      {act.category}
                    </span>
                    {act.times_done > 0 && (
                      <span className="font-mono text-[10px] font-semibold text-sage">
                        ✓ {act.times_done}×
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-semibold leading-snug truncate">{act.title}</div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {act.is_vetoed ? (
                    <button
                      type="button"
                      onClick={async () => {
                        await api.updateActivity(act.id, { is_vetoed: 0, vetoed_by: '' });
                        await onRefresh();
                      }}
                      className="p-2 rounded-lg text-umber hover:bg-parchment cursor-pointer"
                      title="Clear veto"
                    >
                      <RotateCcw size={14} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenSchedule(act.title, defaultSchedDate)}
                      className="px-2.5 py-1.5 rounded-lg bg-parchment border border-stone text-xs font-semibold text-terracotta cursor-pointer"
                    >
                      Plan
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      await api.deleteActivity(act.id);
                      await onRefresh();
                    }}
                    className="p-1.5 text-taupe hover:text-terracotta cursor-pointer"
                    aria-label="Delete"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Viewing Backlog */}
        <section
          className={`lg:col-span-4 bg-parchment border border-stone rounded-2xl p-4 space-y-3 ${
            section === 'activities' ? 'hidden lg:block' : ''
          }`}
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold">Viewing Backlog</h2>
            <button
              type="button"
              onClick={spinShow}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-linen border border-stone text-xs font-semibold cursor-pointer"
            >
              <Dices size={13} />
              Pick
            </button>
          </div>

          {pickedShow && (
            <div className="p-3 rounded-xl bg-indigo-soft text-indigo-ink">
              <div className="font-mono text-[10px] font-semibold uppercase">Tonight&apos;s Pick</div>
              <div className="font-display text-lg font-semibold">{pickedShow.title}</div>
            </div>
          )}

          <form onSubmit={handleAddViewing} className="flex gap-2">
            <input
              className="flex-1 px-3 py-2 rounded-xl bg-white border border-stone-strong text-xs sm:text-sm"
              placeholder="Add show or movie..."
              value={newShowTitle}
              onChange={(e) => setNewShowTitle(e.target.value)}
            />
            <button
              type="submit"
              className="px-3 py-2 rounded-xl bg-terracotta text-parchment text-xs font-semibold cursor-pointer"
              aria-label="Add show"
            >
              <Plus size={16} />
            </button>
          </form>

          <div className="space-y-2">
            {data.viewing.map((v) => (
              <div
                key={v.id}
                className="flex items-center justify-between gap-2 p-3 rounded-xl bg-linen border border-stone"
              >
                <span
                  className={`text-sm font-medium ${
                    v.status === 'finished' ? 'line-through text-taupe' : ''
                  }`}
                >
                  {v.title}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => cycleShowStatus(v)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                      v.status === 'watching'
                        ? 'bg-terracotta-soft text-terracotta'
                        : v.status === 'finished'
                          ? 'bg-sage-soft text-sage'
                          : 'bg-indigo-soft text-indigo-ink'
                    }`}
                  >
                    {v.status === 'backlog'
                      ? 'Up Next'
                      : v.status === 'watching'
                        ? 'Watching'
                        : 'Done'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.deleteViewing(v.id);
                      await onRefresh();
                    }}
                    className="p-1 text-taupe hover:text-terracotta cursor-pointer"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
