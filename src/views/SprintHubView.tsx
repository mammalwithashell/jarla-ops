import {
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  HeartHandshake,
  MapPin,
  Sparkles,
  Tag,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../api';
import type { BootstrapData, CalendarEvent, Sprint, TabId } from '../types';
import {
  formatEventTime,
  formatFullDate,
  formatShortDate,
  getDaysInRange,
} from '../utils/dates';

interface SprintHubViewProps {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onNavigate: (tab: TabId) => void;
  onOpenSchedule: (defaultTitle?: string, defaultDate?: string) => void;
  onNotify: (msg: string) => void;
}

const DOW_SHORT = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export function SprintHubView({
  data,
  onRefresh,
  onNavigate,
  onOpenSchedule,
  onNotify,
}: SprintHubViewProps) {
  const [selectedCode, setSelectedCode] = useState(data.currentSprint.code);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [showRoutine, setShowRoutine] = useState(false);
  const [focusedDay, setFocusedDay] = useState<string | null>(null);
  const [creatingMarkers, setCreatingMarkers] = useState(false);

  const selectedSprint: Sprint =
    data.sprints.find((s) => s.code === selectedCode) || data.currentSprint;
  const selectedIdx = data.sprints.findIndex((s) => s.code === selectedSprint.code);

  useEffect(() => {
    let active = true;
    api
      .getCalendar(selectedSprint.start_date, selectedSprint.end_date, showRoutine)
      .then((res) => {
        if (active) setEvents(res.events);
      });
    return () => {
      active = false;
    };
  }, [
    selectedSprint.start_date,
    selectedSprint.end_date,
    showRoutine,
    data.settings.lastCalendarSync,
  ]);

  const weekADays = getDaysInRange(selectedSprint.week_a_start, 7);
  const weekBDays = getDaysInRange(selectedSprint.week_b_start, 7);

  const eventsByDay = new Map<string, CalendarEvent[]>();
  for (const ev of events) {
    const day = ev.start_time.slice(0, 10);
    const list = eventsByDay.get(day) || [];
    list.push(ev);
    eventsByDay.set(day, list);
  }

  const nextJarlaTime = data.upcomingAnchors.find((e) => e.event_category === 'jarla_time');
  const nextDoingWork = data.upcomingAnchors.find((e) => e.event_category === 'doing_the_work');

  async function toggleSprintType() {
    const nextType =
      selectedSprint.sprint_type === 'regular' ? 'pallet_cleanser' : 'regular';
    const nextQuota =
      nextType === 'pallet_cleanser'
        ? data.settings.palletCleanserQuota
        : data.settings.defaultQuota;
    await api.updateSprint(selectedSprint.code, {
      sprint_type: nextType,
      quota_target: nextQuota,
    });
    await onRefresh();
    onNotify(
      `${selectedSprint.code} set to ${nextType === 'pallet_cleanser' ? 'Pallet Cleanser' : 'Regular'}`
    );
  }

  async function adjustQuota(delta: number) {
    const next = Math.max(0, Math.min(10, selectedSprint.quota_target + delta));
    await api.updateSprint(selectedSprint.code, { quota_target: next });
    await onRefresh();
  }

  async function handleGenerateMarkers() {
    setCreatingMarkers(true);
    try {
      const res = await api.createSprintMarkers(4);
      await onRefresh();
      onNotify(
        res.created.length > 0
          ? `Added ${res.created.length} sprint markers`
          : 'Sprint markers are already up to date'
      );
    } finally {
      setCreatingMarkers(false);
    }
  }

  function eventBadgeStyle(ev: CalendarEvent) {
    if (ev.is_routine_noise) return 'bg-sand text-taupe border-transparent';
    if (ev.event_category === 'jarla_time')
      return 'bg-terracotta-soft text-terracotta border-terracotta/25';
    if (ev.event_category === 'doing_the_work')
      return 'bg-indigo-soft text-indigo-ink border-indigo-ink/25';
    if (ev.event_category === 'walk') return 'bg-sage-soft text-sage border-sage/25';
    if (ev.event_category === 'solo_hint') return 'bg-plum-soft text-plum border-plum/25';
    return 'bg-ochre-soft text-espresso border-ochre/30';
  }

  function renderDayStrip(label: string, days: string[]) {
    return (
      <div>
        <div className="text-[11px] font-mono font-semibold text-taupe uppercase tracking-wider mb-1.5">
          {label}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {days.map((day, idx) => {
            const list = eventsByDay.get(day) || [];
            const isToday = day === data.today;
            const isFocused = focusedDay === day;
            const hasJarla = list.some((e) => e.event_category === 'jarla_time');
            const hasOuting = list.some(
              (e) => !e.is_routine_noise && e.event_category !== 'jarla_time'
            );
            return (
              <button
                key={day}
                type="button"
                onClick={() => setFocusedDay(isFocused ? null : day)}
                className={`flex flex-col items-center justify-center py-2 rounded-xl border transition cursor-pointer ${
                  isFocused
                    ? 'bg-espresso text-parchment border-espresso'
                    : isToday
                      ? 'bg-terracotta-soft border-terracotta text-espresso'
                      : 'bg-linen/70 border-transparent hover:border-stone-strong text-espresso'
                }`}
              >
                <span
                  className={`text-[10px] font-semibold ${
                    isFocused ? 'text-parchment/70' : 'text-taupe'
                  }`}
                >
                  {DOW_SHORT[idx]}
                </span>
                <span className="font-mono text-sm font-semibold leading-tight mt-0.5">
                  {Number(day.slice(8))}
                </span>
                <div className="flex items-center gap-0.5 h-2 mt-0.5">
                  {hasJarla && <span className="w-1.5 h-1.5 rounded-full bg-terracotta" />}
                  {hasOuting && <span className="w-1.5 h-1.5 rounded-full bg-ochre" />}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const agendaDays = [...weekADays, ...weekBDays].filter((day) => {
    if (focusedDay) return day === focusedDay;
    return (eventsByDay.get(day) || []).length > 0;
  });

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-end justify-between gap-3">
        <div>
          <div className="font-mono text-[11px] uppercase tracking-wider text-terracotta font-semibold">
            Block {selectedSprint.block_num} · Sprint {selectedSprint.sprint_num}
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold mt-0.5">Sprint &amp; Calendar</h1>
        </div>
        <button
          type="button"
          onClick={() => onOpenSchedule('', data.today)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-terracotta text-parchment text-xs sm:text-sm font-semibold shadow-xs active:scale-[0.98] transition cursor-pointer"
        >
          <CalendarPlus size={16} />
          <span>Schedule</span>
        </button>
      </div>

      {/* Sprint Quota Hero Card */}
      <section className="bg-parchment border border-stone rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-display text-2xl font-semibold">{selectedSprint.code}</span>
              {selectedSprint.is_current && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sage-soft text-sage">
                  Week {selectedSprint.current_week}
                </span>
              )}
              <button
                type="button"
                onClick={toggleSprintType}
                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold cursor-pointer ${
                  selectedSprint.sprint_type === 'pallet_cleanser'
                    ? 'bg-indigo-soft text-indigo-ink'
                    : 'bg-terracotta-soft text-terracotta'
                }`}
              >
                {selectedSprint.sprint_type === 'pallet_cleanser'
                  ? 'Pallet Cleanser ↻'
                  : 'Regular ↻'}
              </button>
            </div>
            <p className="text-xs text-umber mt-1">
              {formatFullDate(selectedSprint.start_date)} —{' '}
              {formatFullDate(selectedSprint.end_date)}
            </p>
          </div>

          <div className="flex items-center gap-1 bg-linen rounded-xl p-1 border border-stone">
            <button
              type="button"
              onClick={() => adjustQuota(-1)}
              className="w-7 h-7 rounded-lg bg-parchment text-sm font-bold text-umber cursor-pointer"
              aria-label="Decrease quota"
            >
              -
            </button>
            <span className="font-mono text-xs font-semibold px-1.5">
              {selectedSprint.quota_target}
            </span>
            <button
              type="button"
              onClick={() => adjustQuota(1)}
              className="w-7 h-7 rounded-lg bg-parchment text-sm font-bold text-umber cursor-pointer"
              aria-label="Increase quota"
            >
              +
            </button>
          </div>
        </div>

        {/* Quota Stamps */}
        <div className="flex items-center justify-between gap-3 pt-3 border-t border-stone">
          <div>
            <div className="text-xs text-taupe font-medium mb-1.5">
              Outing quota ({selectedSprint.quota_completed} of {selectedSprint.quota_target})
            </div>
            <div className="flex items-center gap-2">
              {Array.from({
                length: Math.max(selectedSprint.quota_target, selectedSprint.quota_completed),
              }).map((_, i) => {
                const filled = i < selectedSprint.quota_completed;
                return (
                  <div
                    key={i}
                    className={`w-8 h-8 rounded-xl grid place-items-center border transition ${
                      filled
                        ? 'bg-sage border-sage text-parchment'
                        : 'border-dashed border-stone-strong text-taupe'
                    }`}
                  >
                    {filled ? <Check size={15} /> : <span className="text-xs">{i + 1}</span>}
                  </div>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('doing-the-work')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-linen border border-stone text-xs font-semibold text-espresso active:scale-[0.98] transition cursor-pointer"
          >
            <HeartHandshake size={15} className="text-terracotta" />
            <span>Doing The Work</span>
          </button>
        </div>
      </section>

      {/* Upcoming Rituals Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('jarla-time')}
          className="text-left bg-parchment border border-stone rounded-2xl p-3.5 flex items-center justify-between gap-3 active:scale-[0.99] transition cursor-pointer"
        >
          <div className="min-w-0">
            <div className="text-[11px] font-mono font-semibold text-terracotta uppercase">
              Next Jarla Time
            </div>
            <div className="text-sm font-semibold mt-0.5 truncate">
              {nextJarlaTime
                ? `${formatFullDate(nextJarlaTime.start_time)} · ${formatEventTime(nextJarlaTime.start_time)}`
                : 'Biweekly Tuesday'}
            </div>
            {nextJarlaTime?.description && (
              <div className="text-xs text-umber truncate mt-0.5">
                {nextJarlaTime.description}
              </div>
            )}
          </div>
          <span className="shrink-0 p-2 rounded-xl bg-terracotta-soft text-terracotta">
            <Sparkles size={17} />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('doing-the-work')}
          className="text-left bg-parchment border border-stone rounded-2xl p-3.5 flex items-center justify-between gap-3 active:scale-[0.99] transition cursor-pointer"
        >
          <div className="min-w-0">
            <div className="text-[11px] font-mono font-semibold text-indigo-ink uppercase">
              Next Doing The Work
            </div>
            <div className="text-sm font-semibold mt-0.5 truncate">
              {nextDoingWork
                ? `${formatFullDate(nextDoingWork.start_time)} · ${formatEventTime(nextDoingWork.start_time)}`
                : 'Biweekly Friday'}
            </div>
            {nextDoingWork?.description && (
              <div className="text-xs text-umber truncate mt-0.5">
                {nextDoingWork.description}
              </div>
            )}
          </div>
          <span className="shrink-0 p-2 rounded-xl bg-indigo-soft text-indigo-ink">
            <HeartHandshake size={17} />
          </span>
        </button>
      </div>

      {/* 14-Day Compact Strip + Sprint Switcher */}
      <section className="bg-parchment border border-stone rounded-2xl p-4 shadow-xs space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={selectedIdx <= 0}
              onClick={() => {
                setFocusedDay(null);
                setSelectedCode(data.sprints[selectedIdx - 1].code);
              }}
              className="p-2 rounded-xl border border-stone bg-linen disabled:opacity-40 cursor-pointer"
              aria-label="Previous sprint"
            >
              <ChevronLeft size={16} />
            </button>
            <select
              aria-label="Select sprint"
              value={selectedSprint.code}
              onChange={(e) => {
                setFocusedDay(null);
                setSelectedCode(e.target.value);
              }}
              className="px-3 py-2 rounded-xl border border-stone bg-linen text-xs sm:text-sm font-semibold"
            >
              {data.sprints.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.code} ({formatShortDate(s.start_date)}–{formatShortDate(s.end_date)})
                  {s.is_current ? ' ★' : ''}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={selectedIdx >= data.sprints.length - 1}
              onClick={() => {
                setFocusedDay(null);
                setSelectedCode(data.sprints[selectedIdx + 1].code);
              }}
              className="p-2 rounded-xl border border-stone bg-linen disabled:opacity-40 cursor-pointer"
              aria-label="Next sprint"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowRoutine((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-stone bg-linen text-xs font-semibold text-umber cursor-pointer"
              title="Toggle office and gym events"
            >
              {showRoutine ? <EyeOff size={14} /> : <Eye size={14} />}
              <span className="hidden sm:inline">{showRoutine ? 'Hide Routine' : 'Routine'}</span>
            </button>
            <button
              type="button"
              onClick={handleGenerateMarkers}
              disabled={creatingMarkers}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-stone bg-linen text-xs font-semibold text-umber cursor-pointer"
              title="Generate missing B#S#WA/WB sprint markers"
            >
              <Tag size={14} />
              <span className="hidden sm:inline">Markers</span>
            </button>
          </div>
        </div>

        <div className="space-y-3">
          {renderDayStrip(`${selectedSprint.code} · Week A`, weekADays)}
          {renderDayStrip(`${selectedSprint.code} · Week B`, weekBDays)}
        </div>

        {focusedDay && (
          <div className="flex items-center justify-between text-xs bg-linen px-3 py-2 rounded-xl">
            <span>
              Filtering to <strong>{formatFullDate(focusedDay)}</strong>
            </span>
            <button
              type="button"
              onClick={() => setFocusedDay(null)}
              className="font-semibold text-terracotta cursor-pointer"
            >
              Show whole sprint
            </button>
          </div>
        )}

        {/* Vertical Mobile-First Day Agenda */}
        <div className="space-y-3 pt-2 border-t border-stone">
          {agendaDays.length === 0 ? (
            <div className="text-center py-6 text-xs text-taupe">
              Nothing scheduled here yet. Tap <strong>+ Schedule</strong> to add a date!
            </div>
          ) : (
            agendaDays.map((day) => {
              const dayList = eventsByDay.get(day) || [];
              const isToday = day === data.today;
              return (
                <div key={day} className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-xs font-semibold ${
                        isToday ? 'text-terracotta' : 'text-umber'
                      }`}
                    >
                      {formatFullDate(day)}
                    </span>
                    {isToday && (
                      <span className="text-[10px] font-mono font-semibold uppercase px-1.5 py-0.5 rounded bg-terracotta text-parchment">
                        Today
                      </span>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {dayList.map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => onNavigate('retrospective')}
                        className={`w-full text-left px-3.5 py-2.5 rounded-xl border flex items-start justify-between gap-3 active:scale-[0.99] transition cursor-pointer ${eventBadgeStyle(ev)}`}
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold leading-snug">{ev.summary}</div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs opacity-80 mt-0.5">
                            <span className="font-mono">
                              {formatEventTime(ev.start_time, ev.all_day)}
                            </span>
                            {ev.location && (
                              <span className="inline-flex items-center gap-0.5 truncate">
                                <MapPin size={11} />
                                {ev.location.split(',')[0]}
                              </span>
                            )}
                          </div>
                        </div>
                        {ev.triage_status === 'confirmed' && (
                          <span className="shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full bg-sage text-parchment">
                            {ev.triage_is_highlight ? '★ Done' : '✓ Done'}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
