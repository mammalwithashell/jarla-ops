import {
  Check,
  ChevronDown,
  ChevronUp,
  MapPin,
  Plus,
  Sparkles,
  Star,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../api';
import { AddOutingSheet } from '../components/AddOutingSheet';
import type { BootstrapData, CalendarEvent, OutingLog, RetroPayload } from '../types';
import {
  addDaysStr,
  formatEventTime,
  formatFullDate,
  formatShortDate,
  getDateParts,
} from '../utils/dates';

interface RetrospectiveViewProps {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
}

const OUTING_TYPES = [
  { value: 'date', label: 'Date' },
  { value: 'jarla_time', label: 'Jarla Time' },
  { value: 'friend_swap', label: 'Friend Swap' },
  { value: 'at_home', label: 'At Home' },
  { value: 'trip', label: 'Trip' },
];

export function RetrospectiveView({ data, onRefresh, onNotify }: RetrospectiveViewProps) {
  const [mode, setMode] = useState<'triage' | 'highlights'>('triage');

  const currentIdx = data.sprints.findIndex((s) => s.code === data.currentSprint.code);
  const prevSprint = currentIdx > 0 ? data.sprints[currentIdx - 1] : data.currentSprint;

  const [activePreset, setActivePreset] = useState('last2');
  const [rangeStart, setRangeStart] = useState(prevSprint.start_date);
  const [rangeEnd, setRangeEnd] = useState(data.today);
  const [showCustomRange, setShowCustomRange] = useState(false);

  const [retro, setRetro] = useState<RetroPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [showRoutineDrawer, setShowRoutineDrawer] = useState(false);
  const [showAddMissing, setShowAddMissing] = useState(false);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const [allOutings, setAllOutings] = useState<OutingLog[]>([]);
  const [highlightsOnly, setHighlightsOnly] = useState(false);
  const [sprintFilter, setSprintFilter] = useState('');

  async function loadRetro() {
    setLoading(true);
    try {
      const payload = await api.getRetro(rangeStart, rangeEnd);
      setRetro(payload);
    } finally {
      setLoading(false);
    }
  }

  async function loadOutingsReel() {
    const res = await api.getOutings({
      highlightsOnly,
      sprint: sprintFilter || undefined,
    });
    setAllOutings(res.outings);
  }

  useEffect(() => {
    loadRetro();
  }, [rangeStart, rangeEnd]);

  useEffect(() => {
    if (mode === 'highlights') loadOutingsReel();
  }, [mode, highlightsOnly, sprintFilter]);

  function applyPreset(key: string) {
    setActivePreset(key);
    setShowCustomRange(false);
    if (key === 'thisSprint') {
      setRangeStart(data.currentSprint.start_date);
      setRangeEnd(data.currentSprint.end_date);
    } else if (key === 'lastSprint') {
      setRangeStart(prevSprint.start_date);
      setRangeEnd(prevSprint.end_date);
    } else if (key === 'last2') {
      setRangeStart(prevSprint.start_date);
      setRangeEnd(data.today);
    } else if (key === 'block2') {
      const b2 = data.sprints.filter((s) => s.block_num === 2);
      if (b2.length) {
        setRangeStart(b2[0].start_date);
        setRangeEnd(b2[b2.length - 1].end_date);
      }
    } else if (key === 'last60') {
      setRangeStart(addDaysStr(data.today, -60));
      setRangeEnd(data.today);
    }
  }

  async function handleTriage(
    ev: CalendarEvent,
    status: 'confirmed' | 'skipped' | 'solo',
    overrides?: {
      outingType?: string;
      countsTowardQuota?: boolean;
      isHighlight?: boolean;
      highlightNote?: string;
      activityBankItemId?: string | null;
    }
  ) {
    const defaultType = ev.event_category === 'jarla_time' ? 'jarla_time' : 'date';
    const note =
      overrides?.highlightNote !== undefined
        ? overrides.highlightNote
        : noteDrafts[ev.id] ?? ev.triage_highlight_note ?? '';

    await api.triageOuting({
      calendarEventId: ev.id,
      title: ev.summary,
      date: ev.start_time.slice(0, 10),
      status,
      outingType: overrides?.outingType ?? ev.triage_outing_type ?? defaultType,
      countsTowardQuota:
        overrides?.countsTowardQuota !== undefined
          ? overrides.countsTowardQuota
          : ev.triage_counts_quota !== null && ev.triage_counts_quota !== undefined
            ? Boolean(ev.triage_counts_quota)
            : true,
      isHighlight:
        overrides?.isHighlight !== undefined
          ? overrides.isHighlight
          : Boolean(ev.triage_is_highlight),
      highlightNote: note,
      location: ev.location || '',
      activityBankItemId:
        overrides?.activityBankItemId !== undefined
          ? overrides.activityBankItemId
          : ev.triage_activity_id || null,
    });
    await Promise.all([loadRetro(), onRefresh()]);
  }

  function renderTriageCard(ev: CalendarEvent) {
    const parts = getDateParts(ev.start_time);
    const status = ev.triage_status || null;
    const isConfirmed = status === 'confirmed';
    const draftNote = noteDrafts[ev.id] ?? ev.triage_highlight_note ?? '';

    return (
      <article
        key={ev.id}
        className={`rounded-2xl border p-4 transition ${
          isConfirmed
            ? 'bg-parchment border-sage/50 shadow-xs'
            : status === 'skipped' || status === 'solo'
              ? 'bg-sand/60 border-stone opacity-65'
              : 'bg-parchment border-stone shadow-xs'
        }`}
      >
        <div className="flex items-start gap-3">
          <div className="w-12 shrink-0 text-center py-1.5 rounded-xl bg-linen border border-stone">
            <div className="font-mono text-[10px] font-semibold uppercase text-terracotta">
              {parts.month}
            </div>
            <div className="font-display text-xl font-bold leading-none mt-0.5">{parts.day}</div>
            <div className="text-[10px] text-taupe mt-0.5">{parts.dow}</div>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="font-display text-base font-semibold leading-snug">{ev.summary}</h3>
              {ev.event_category === 'jarla_time' && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-terracotta-soft text-terracotta">
                  Jarla Time
                </span>
              )}
              {ev.event_category === 'solo_hint' && !status && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-plum-soft text-plum">
                  Solo?
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-umber mt-0.5">
              <span className="font-mono">{formatEventTime(ev.start_time, ev.all_day)}</span>
              {ev.location && (
                <span className="inline-flex items-center gap-0.5">
                  <MapPin size={11} />
                  {ev.location.split(',')[0]}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Thumb-friendly full-width triage buttons */}
        <div className="grid grid-cols-3 gap-2 mt-3.5">
          <button
            type="button"
            onClick={() => handleTriage(ev, 'confirmed')}
            className={`py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border transition active:scale-[0.98] cursor-pointer ${
              status === 'confirmed'
                ? 'bg-sage border-sage text-parchment'
                : 'bg-linen border-stone-strong text-espresso'
            }`}
          >
            <Check size={14} />
            Did it!
          </button>
          <button
            type="button"
            onClick={() => handleTriage(ev, 'skipped')}
            className={`py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border transition active:scale-[0.98] cursor-pointer ${
              status === 'skipped'
                ? 'bg-umber border-umber text-parchment'
                : 'bg-linen border-stone-strong text-umber'
            }`}
          >
            <X size={14} />
            Skipped
          </button>
          <button
            type="button"
            onClick={() => handleTriage(ev, 'solo')}
            className={`py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border transition active:scale-[0.98] cursor-pointer ${
              status === 'solo'
                ? 'bg-plum border-plum text-parchment'
                : 'bg-linen border-stone-strong text-umber'
            }`}
          >
            <User size={14} />
            Solo
          </button>
        </div>

        {isConfirmed && (
          <div className="mt-3.5 pt-3.5 border-t border-dashed border-stone space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex gap-1 overflow-x-auto no-scrollbar">
                {OUTING_TYPES.map((t) => {
                  const active = (ev.triage_outing_type || 'date') === t.value;
                  return (
                    <button
                      key={t.value}
                      type="button"
                      onClick={() => handleTriage(ev, 'confirmed', { outingType: t.value })}
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold border whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-espresso text-parchment border-espresso'
                          : 'bg-linen text-umber border-stone'
                      }`}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-umber cursor-pointer">
                <input
                  type="checkbox"
                  className="w-4 h-4 accent-sage"
                  checked={Boolean(ev.triage_counts_quota)}
                  onChange={(e) =>
                    handleTriage(ev, 'confirmed', { countsTowardQuota: e.target.checked })
                  }
                />
                Counts for quota
              </label>

              <button
                type="button"
                onClick={() =>
                  handleTriage(ev, 'confirmed', { isHighlight: !ev.triage_is_highlight })
                }
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
                  ev.triage_is_highlight
                    ? 'bg-ochre-soft border-ochre text-ochre'
                    : 'bg-white border-stone-strong text-umber'
                }`}
              >
                <Star size={13} fill={ev.triage_is_highlight ? 'currentColor' : 'none'} />
                {ev.triage_is_highlight ? 'Highlight ★' : 'Star Highlight'}
              </button>
            </div>

            <div className="flex gap-2">
              <input
                className="flex-1 px-3 py-2 rounded-xl bg-white border border-stone-strong text-xs sm:text-sm"
                placeholder="Memory or highlight note..."
                value={draftNote}
                onChange={(e) =>
                  setNoteDrafts((prev) => ({ ...prev, [ev.id]: e.target.value }))
                }
                onBlur={() => {
                  if (draftNote !== (ev.triage_highlight_note || '')) {
                    handleTriage(ev, 'confirmed', { highlightNote: draftNote });
                  }
                }}
              />
              <button
                type="button"
                onClick={() => {
                  handleTriage(ev, 'confirmed', { highlightNote: draftNote });
                  onNotify('Saved memory note');
                }}
                className="px-3 py-2 rounded-xl bg-linen border border-stone-strong text-xs font-semibold cursor-pointer"
              >
                Save
              </button>
            </div>
          </div>
        )}
      </article>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-end justify-between gap-3">
        <div>
          <div className="font-mono text-[11px] uppercase tracking-wider text-terracotta font-semibold">
            Confirm &amp; Remember
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold mt-0.5">Retrospective</h1>
        </div>
        <button
          type="button"
          onClick={() => setShowAddMissing(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-terracotta text-parchment text-xs sm:text-sm font-semibold shadow-xs active:scale-[0.98] transition cursor-pointer"
        >
          <Plus size={16} />
          <span>Add Missing</span>
        </button>
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-2 p-1 rounded-2xl bg-sand border border-stone">
        <button
          type="button"
          onClick={() => setMode('triage')}
          className={`py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer ${
            mode === 'triage' ? 'bg-parchment text-espresso shadow-xs' : 'text-umber'
          }`}
        >
          Calendar Triage
        </button>
        <button
          type="button"
          onClick={() => setMode('highlights')}
          className={`py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer ${
            mode === 'highlights' ? 'bg-parchment text-espresso shadow-xs' : 'text-umber'
          }`}
        >
          Highlights Reel ({data.totalConfirmedOutings})
        </button>
      </div>

      {mode === 'triage' ? (
        <>
          {/* Horizontally Scrollable Date Presets */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {[
                { key: 'last2', label: 'Last 2 Sprints' },
                { key: 'thisSprint', label: `This (${data.currentSprint.code})` },
                { key: 'lastSprint', label: `Last (${prevSprint.code})` },
                { key: 'block2', label: 'Block 2' },
                { key: 'last60', label: '60 Days' },
              ].map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => applyPreset(p.key)}
                  className={`px-3.5 py-2 rounded-full text-xs font-semibold whitespace-nowrap border transition cursor-pointer ${
                    activePreset === p.key && !showCustomRange
                      ? 'bg-espresso text-parchment border-espresso'
                      : 'bg-parchment text-umber border-stone'
                  }`}
                >
                  {p.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setShowCustomRange((v) => !v);
                  setActivePreset('custom');
                }}
                className={`px-3.5 py-2 rounded-full text-xs font-semibold whitespace-nowrap border transition cursor-pointer ${
                  showCustomRange || activePreset === 'custom'
                    ? 'bg-espresso text-parchment border-espresso'
                    : 'bg-parchment text-umber border-stone'
                }`}
              >
                Custom Dates
              </button>
            </div>

            {showCustomRange && (
              <div className="grid grid-cols-2 gap-2.5 bg-parchment border border-stone rounded-2xl p-3">
                <div>
                  <label className="block text-[11px] font-semibold text-taupe mb-1">From</label>
                  <input
                    type="date"
                    className="w-full px-2.5 py-2 rounded-xl bg-linen border border-stone text-xs"
                    value={rangeStart}
                    onChange={(e) => setRangeStart(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-taupe mb-1">To</label>
                  <input
                    type="date"
                    className="w-full px-2.5 py-2 rounded-xl bg-linen border border-stone text-xs"
                    value={rangeEnd}
                    onChange={(e) => setRangeEnd(e.target.value)}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Stats Strip */}
          {retro && (
            <div className="grid grid-cols-4 gap-2">
              <div className="bg-parchment border border-stone rounded-2xl p-3 text-center">
                <div className="font-display text-xl font-bold text-terracotta leading-none">
                  {retro.stats.pendingCount}
                </div>
                <div className="text-[11px] text-taupe font-medium mt-1">Pending</div>
              </div>
              <div className="bg-parchment border border-stone rounded-2xl p-3 text-center">
                <div className="font-display text-xl font-bold text-sage leading-none">
                  {retro.stats.confirmedCount}
                </div>
                <div className="text-[11px] text-taupe font-medium mt-1">Done</div>
              </div>
              <div className="bg-parchment border border-stone rounded-2xl p-3 text-center">
                <div className="font-display text-xl font-bold leading-none">
                  {retro.stats.quotaCount}
                </div>
                <div className="text-[11px] text-taupe font-medium mt-1">Quota</div>
              </div>
              <div className="bg-parchment border border-stone rounded-2xl p-3 text-center">
                <div className="font-display text-xl font-bold text-ochre leading-none">
                  ★ {retro.stats.highlightsCount}
                </div>
                <div className="text-[11px] text-taupe font-medium mt-1">Stars</div>
              </div>
            </div>
          )}

          {/* Triage Feed */}
          {loading && !retro ? (
            <div className="bg-parchment border border-stone rounded-2xl p-8 text-center text-sm text-taupe">
              Loading calendar events...
            </div>
          ) : (
            <div className="space-y-3">
              {retro?.manualOutings.map((m) => (
                <article
                  key={m.id}
                  className="bg-parchment border border-sage/50 rounded-2xl p-4 flex items-start justify-between gap-3 shadow-xs"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="font-display text-base font-semibold">{m.title}</h3>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sage-soft text-sage">
                        Added
                      </span>
                      <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-linen">
                        {m.sprint_code}
                      </span>
                      {Boolean(m.is_highlight) && (
                        <span className="text-xs text-ochre font-semibold">★</span>
                      )}
                    </div>
                    <div className="text-xs text-umber mt-0.5">{formatFullDate(m.date)}</div>
                    {m.highlight_note && (
                      <p className="text-xs text-espresso italic mt-1.5 pl-2.5 border-l-2 border-ochre">
                        {m.highlight_note}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.deleteOuting(m.id);
                      await Promise.all([loadRetro(), onRefresh()]);
                      onNotify('Removed outing');
                    }}
                    className="p-2 rounded-xl text-taupe hover:text-terracotta cursor-pointer"
                    aria-label="Delete"
                  >
                    <Trash2 size={15} />
                  </button>
                </article>
              ))}

              {retro?.candidates.length ? (
                retro.candidates.map(renderTriageCard)
              ) : (
                <div className="bg-parchment border border-stone rounded-2xl p-8 text-center space-y-2">
                  <p className="text-sm font-semibold text-umber">
                    No outing candidates in {formatShortDate(rangeStart)} –{' '}
                    {formatShortDate(rangeEnd)}
                  </p>
                  <p className="text-xs text-taupe">
                    Tap <strong>+ Add Missing</strong> to log something spontaneous.
                  </p>
                </div>
              )}

              {retro && retro.routineHidden.length > 0 && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setShowRoutineDrawer((v) => !v)}
                    className="w-full flex items-center justify-between px-4 py-3 rounded-2xl border border-dashed border-stone-strong text-xs font-semibold text-umber cursor-pointer"
                  >
                    <span>
                      {retro.routineHidden.length} routine events hidden (office, gym, errands)
                    </span>
                    {showRoutineDrawer ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </button>
                  {showRoutineDrawer && (
                    <div className="space-y-2.5 mt-2.5">
                      {retro.routineHidden.map(renderTriageCard)}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        /* Highlights Memory Reel */
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setHighlightsOnly((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold border cursor-pointer ${
                highlightsOnly
                  ? 'bg-ochre-soft border-ochre text-ochre'
                  : 'bg-parchment border-stone text-umber'
              }`}
            >
              <Star size={13} fill={highlightsOnly ? 'currentColor' : 'none'} />
              Highlights Only
            </button>
            <select
              aria-label="Filter by sprint"
              className="px-3 py-2 rounded-full bg-parchment border border-stone text-xs font-semibold text-umber"
              value={sprintFilter}
              onChange={(e) => setSprintFilter(e.target.value)}
            >
              <option value="">All Sprints</option>
              {data.sprints.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.code}
                </option>
              ))}
            </select>
          </div>

          {allOutings.length === 0 ? (
            <div className="bg-parchment border border-stone rounded-2xl p-8 text-center space-y-2">
              <Sparkles size={24} className="mx-auto text-ochre" />
              <h3 className="font-display text-lg font-semibold">Your memory reel starts here</h3>
              <p className="text-xs text-umber max-w-xs mx-auto">
                Confirm outings in <strong>Calendar Triage</strong> and star your favorites so you
                can look back anytime.
              </p>
              <button
                type="button"
                onClick={() => setMode('triage')}
                className="mt-2 px-4 py-2.5 rounded-xl bg-terracotta text-parchment text-xs font-semibold cursor-pointer"
              >
                Start Triaging
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {allOutings.map((o) => (
                <article
                  key={o.id}
                  className={`rounded-2xl border p-4 flex flex-col gap-2 shadow-xs ${
                    o.is_highlight
                      ? 'bg-gradient-to-b from-ochre-soft/40 to-parchment border-ochre/50'
                      : 'bg-parchment border-stone'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-full bg-linen">
                        {o.sprint_code}
                      </span>
                      <span className="text-xs text-taupe">{formatFullDate(o.date)}</span>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.updateOuting(o.id, { isHighlight: !o.is_highlight });
                        await Promise.all([loadOutingsReel(), onRefresh()]);
                      }}
                      className="p-1.5 rounded-full cursor-pointer"
                    >
                      <Star
                        size={16}
                        className={o.is_highlight ? 'text-ochre' : 'text-taupe'}
                        fill={o.is_highlight ? 'currentColor' : 'none'}
                      />
                    </button>
                  </div>
                  <h3 className="font-display text-lg font-semibold leading-snug">{o.title}</h3>
                  {o.highlight_note && (
                    <blockquote className="font-display italic text-sm text-espresso pl-3 border-l-2 border-ochre">
                      {o.highlight_note}
                    </blockquote>
                  )}
                  <div className="flex items-center gap-2 text-xs text-taupe pt-1 mt-auto">
                    <span className="px-2 py-0.5 rounded-full bg-sage-soft text-sage font-semibold">
                      {o.outing_type.replace('_', ' ')}
                    </span>
                    {Boolean(o.counts_toward_quota) && <span>Quota ✓</span>}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {showAddMissing && (
        <AddOutingSheet
          defaultDate={rangeEnd || data.today}
          activities={data.activities}
          onClose={() => setShowAddMissing(false)}
          onAdded={async () => {
            setShowAddMissing(false);
            await Promise.all([loadRetro(), loadOutingsReel(), onRefresh()]);
            onNotify('Logged outing to retrospective!');
          }}
        />
      )}
    </div>
  );
}
