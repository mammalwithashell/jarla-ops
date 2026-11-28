import {
  CalendarPlus,
  CheckCircle2,
  History,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../api';
import type { ActionItem, AgendaTopic, BootstrapData, TabId, WorkSession } from '../types';
import { formatFullDate, formatShortDate } from '../utils/dates';

interface DoingTheWorkViewProps {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onNavigate: (tab: TabId) => void;
  onOpenSchedule: (defaultTitle?: string, defaultDate?: string) => void;
  onNotify: (msg: string) => void;
}

const MOOD_LABELS = ['Drained', 'Stretched', 'Steady', 'Good', 'Thriving'];

export function DoingTheWorkView({
  data,
  onRefresh,
  onNavigate,
  onOpenSchedule,
  onNotify,
}: DoingTheWorkViewProps) {
  const [activeSession, setActiveSession] = useState<WorkSession | null>(
    () => data.sessions.find((s) => s.status === 'in_progress') || data.sessions[0] || null
  );
  const [step, setStep] = useState(1);
  const [showArchive, setShowArchive] = useState(false);
  const [newTopicText, setNewTopicText] = useState('');
  const [newActionText, setNewActionText] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (activeSession) {
      const fresh = data.sessions.find((s) => s.id === activeSession.id);
      if (fresh) setActiveSession(fresh);
    }
  }, [data.sessions]);

  async function startNewSession() {
    const res = await api.createSession({
      date: data.today,
      sprint_code: data.currentSprint.code,
    });
    await onRefresh();
    setActiveSession(res.session);
    setShowArchive(false);
    setStep(1);
    onNotify(`Started session for ${res.session.sprint_code}`);
  }

  async function saveDraft(patch?: Partial<WorkSession>, message?: string) {
    if (!activeSession) return;
    setSaving(true);
    try {
      const merged = { ...activeSession, ...patch };
      const res = await api.updateSession(activeSession.id, {
        status: merged.status,
        james_mood: merged.james_mood,
        james_note: merged.james_note,
        carla_mood: merged.carla_mood,
        carla_note: merged.carla_note,
        agenda_topics: merged.agenda_topics,
        went_well: merged.went_well,
        could_improve: merged.could_improve,
        action_items: merged.action_items,
        next_sprint_plan: merged.next_sprint_plan,
      });
      setActiveSession(res.session);
      await onRefresh();
      if (message) onNotify(message);
    } finally {
      setSaving(false);
    }
  }

  function addTopic() {
    if (!activeSession || !newTopicText.trim()) return;
    const topic: AgendaTopic = {
      id: crypto.randomUUID(),
      text: newTopicText.trim(),
      owner: 'both',
      discussed: false,
    };
    const next = [...activeSession.agenda_topics, topic];
    setActiveSession({ ...activeSession, agenda_topics: next });
    setNewTopicText('');
    saveDraft({ agenda_topics: next });
  }

  function addAction() {
    if (!activeSession || !newActionText.trim()) return;
    const item: ActionItem = {
      id: crypto.randomUUID(),
      text: newActionText.trim(),
      owner: 'both',
      done: false,
    };
    const next = [...activeSession.action_items, item];
    setActiveSession({ ...activeSession, action_items: next });
    setNewActionText('');
    saveDraft({ action_items: next });
  }

  const currentIdx = data.sprints.findIndex((s) => s.code === data.currentSprint.code);
  const nextSprint =
    currentIdx >= 0 && currentIdx < data.sprints.length - 1
      ? data.sprints[currentIdx + 1]
      : data.currentSprint;
  const freshIdeas = data.activities.filter((a) => !a.is_vetoed && a.times_done === 0).slice(0, 6);

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <div className="font-mono text-[11px] uppercase tracking-wider text-terracotta font-semibold">
            Biweekly Check-In
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold mt-0.5">Doing The Work</h1>
        </div>
        <div className="flex items-center gap-2">
          {data.sessions.length > 0 && (
            <button
              type="button"
              onClick={() => setShowArchive((v) => !v)}
              className="p-2.5 rounded-xl bg-parchment border border-stone text-umber cursor-pointer"
              aria-label="Session history"
            >
              <History size={16} />
            </button>
          )}
          <button
            type="button"
            onClick={startNewSession}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-terracotta text-parchment text-xs sm:text-sm font-semibold shadow-xs cursor-pointer"
          >
            <Plus size={16} />
            <span>New</span>
          </button>
        </div>
      </div>

      {showArchive && (
        <section className="bg-parchment border border-stone rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold">Past Sessions</h2>
            <button
              type="button"
              onClick={() => setShowArchive(false)}
              className="text-xs font-semibold text-umber cursor-pointer"
            >
              Close
            </button>
          </div>
          {data.sessions.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setActiveSession(s);
                setShowArchive(false);
              }}
              className={`w-full text-left p-3 rounded-xl border flex items-center justify-between cursor-pointer ${
                activeSession?.id === s.id
                  ? 'bg-terracotta-soft/40 border-terracotta'
                  : 'bg-linen border-stone'
              }`}
            >
              <div>
                <div className="text-sm font-semibold">
                  <span className="font-mono mr-2">{s.sprint_code}</span>
                  {formatFullDate(s.date)}
                </div>
                <div className="text-xs text-umber mt-0.5">
                  {data.settings.partnerA}: {MOOD_LABELS[s.james_mood - 1]} ·{' '}
                  {data.settings.partnerB}: {MOOD_LABELS[s.carla_mood - 1]}
                </div>
              </div>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                  s.status === 'completed'
                    ? 'bg-sage-soft text-sage'
                    : 'bg-ochre-soft text-ochre'
                }`}
              >
                {s.status === 'completed' ? 'Done' : 'Active'}
              </span>
            </button>
          ))}
        </section>
      )}

      {!activeSession ? (
        <section className="bg-parchment border border-stone rounded-2xl p-8 text-center space-y-3">
          <Sparkles size={26} className="mx-auto text-terracotta" />
          <h2 className="font-display text-xl font-semibold">Ready to check in?</h2>
          <p className="text-xs sm:text-sm text-umber max-w-sm mx-auto">
            Start a guided session for <strong>{data.currentSprint.code}</strong>—we&apos;ll pull
            any agenda notes from your <strong>Doing The Work</strong> calendar invite.
          </p>
          <button
            type="button"
            onClick={startNewSession}
            className="px-5 py-3 rounded-xl bg-terracotta text-parchment text-sm font-semibold cursor-pointer"
          >
            Start Session ({data.currentSprint.code})
          </button>
        </section>
      ) : (
        <>
          {/* Mobile-First 4-Step Progress Bar */}
          <div className="grid grid-cols-4 gap-1.5">
            {[
              { n: 1, label: '1. Pulse' },
              { n: 2, label: '2. Mind' },
              { n: 3, label: '3. Retro' },
              { n: 4, label: '4. Plan' },
            ].map((item) => (
              <button
                key={item.n}
                type="button"
                onClick={() => setStep(item.n)}
                className={`py-2.5 px-1 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                  step === item.n
                    ? 'bg-espresso text-parchment border-espresso'
                    : step > item.n
                      ? 'bg-sage-soft text-sage border-sage/30'
                      : 'bg-parchment text-umber border-stone'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <section className="bg-parchment border border-stone rounded-2xl p-4 sm:p-6 shadow-xs space-y-4">
            {step === 1 && (
              <div className="space-y-4">
                <div>
                  <h2 className="font-display text-xl font-semibold">Pulse Check</h2>
                  <p className="text-xs text-umber">
                    How have your energy, solo time, and connection felt this sprint?
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* James */}
                  <div className="bg-linen rounded-2xl p-4 space-y-3 border border-stone">
                    <div className="font-display font-semibold text-base">
                      {data.settings.partnerA}
                    </div>
                    <div className="grid grid-cols-5 gap-1">
                      {MOOD_LABELS.map((lbl, idx) => {
                        const val = idx + 1;
                        return (
                          <button
                            key={lbl}
                            type="button"
                            onClick={() =>
                              setActiveSession({ ...activeSession, james_mood: val })
                            }
                            className={`py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                              activeSession.james_mood === val
                                ? 'bg-terracotta text-parchment border-terracotta'
                                : 'bg-parchment text-umber border-stone'
                            }`}
                          >
                            <div>{val}</div>
                            <div className="text-[9px] font-medium truncate px-0.5 opacity-85">
                              {lbl}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    <textarea
                      rows={3}
                      className="w-full px-3 py-2.5 rounded-xl bg-white border border-stone-strong text-sm"
                      placeholder={`What's on ${data.settings.partnerA}'s mind?`}
                      value={activeSession.james_note}
                      onChange={(e) =>
                        setActiveSession({ ...activeSession, james_note: e.target.value })
                      }
                      onBlur={() => saveDraft()}
                    />
                  </div>

                  {/* Carla */}
                  <div className="bg-linen rounded-2xl p-4 space-y-3 border border-stone">
                    <div className="font-display font-semibold text-base">
                      {data.settings.partnerB}
                    </div>
                    <div className="grid grid-cols-5 gap-1">
                      {MOOD_LABELS.map((lbl, idx) => {
                        const val = idx + 1;
                        return (
                          <button
                            key={lbl}
                            type="button"
                            onClick={() =>
                              setActiveSession({ ...activeSession, carla_mood: val })
                            }
                            className={`py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                              activeSession.carla_mood === val
                                ? 'bg-plum text-parchment border-plum'
                                : 'bg-parchment text-umber border-stone'
                            }`}
                          >
                            <div>{val}</div>
                            <div className="text-[9px] font-medium truncate px-0.5 opacity-85">
                              {lbl}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    <textarea
                      rows={3}
                      className="w-full px-3 py-2.5 rounded-xl bg-white border border-stone-strong text-sm"
                      placeholder={`What's on ${data.settings.partnerB}'s mind?`}
                      value={activeSession.carla_note}
                      onChange={(e) =>
                        setActiveSession({ ...activeSession, carla_note: e.target.value })
                      }
                      onBlur={() => saveDraft()}
                    />
                  </div>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-xl font-semibold">On Our Mind</h2>
                    <p className="text-xs text-umber">
                      Check off talking points and jot down follow-up actions.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await saveDraft();
                      try {
                        const res = await api.syncDtwAgenda(activeSession.id);
                        await onRefresh();
                        onNotify(
                          `Synced agenda to Doing The Work (${res.date})${res.syncedToGoogle ? ' on Google Calendar' : ''}`
                        );
                      } catch (err) {
                        onNotify(err instanceof Error ? err.message : 'No upcoming invite found');
                      }
                    }}
                    className="shrink-0 inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-indigo-soft text-indigo-ink text-xs font-semibold cursor-pointer"
                  >
                    <CalendarPlus size={13} />
                    Push to Invite
                  </button>
                </div>

                <div className="flex gap-2">
                  <input
                    className="flex-1 px-3.5 py-2.5 rounded-xl bg-white border border-stone-strong text-sm"
                    placeholder="Add a talking point..."
                    value={newTopicText}
                    onChange={(e) => setNewTopicText(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && addTopic()}
                  />
                  <button
                    type="button"
                    onClick={addTopic}
                    className="px-4 py-2.5 rounded-xl bg-terracotta text-parchment text-xs font-semibold cursor-pointer"
                  >
                    Add
                  </button>
                </div>

                <div className="space-y-2">
                  {activeSession.agenda_topics.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center gap-3 p-3 rounded-xl bg-linen border border-stone"
                    >
                      <input
                        type="checkbox"
                        className="w-4 h-4 accent-sage shrink-0"
                        checked={t.discussed}
                        onChange={() => {
                          const next = activeSession.agenda_topics.map((x) =>
                            x.id === t.id ? { ...x, discussed: !x.discussed } : x
                          );
                          setActiveSession({ ...activeSession, agenda_topics: next });
                          saveDraft({ agenda_topics: next });
                        }}
                      />
                      <span
                        className={`flex-1 text-sm ${
                          t.discussed ? 'line-through text-taupe' : 'text-espresso'
                        }`}
                      >
                        {t.text}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const next = activeSession.agenda_topics.filter((x) => x.id !== t.id);
                          setActiveSession({ ...activeSession, agenda_topics: next });
                          saveDraft({ agenda_topics: next });
                        }}
                        className="p-1.5 text-taupe hover:text-terracotta cursor-pointer"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="pt-2 border-t border-stone space-y-2.5">
                  <div className="text-xs font-semibold text-umber">Action Items</div>
                  <div className="flex gap-2">
                    <input
                      className="flex-1 px-3.5 py-2.5 rounded-xl bg-white border border-stone-strong text-sm"
                      placeholder="Add a follow-up action..."
                      value={newActionText}
                      onChange={(e) => setNewActionText(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && addAction()}
                    />
                    <button
                      type="button"
                      onClick={addAction}
                      className="px-3.5 py-2.5 rounded-xl bg-linen border border-stone-strong text-xs font-semibold cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                  {activeSession.action_items.map((a) => (
                    <label
                      key={a.id}
                      className="flex items-center gap-3 p-3 rounded-xl bg-linen border border-stone cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        className="w-4 h-4 accent-sage"
                        checked={a.done}
                        onChange={() => {
                          const next = activeSession.action_items.map((x) =>
                            x.id === a.id ? { ...x, done: !x.done } : x
                          );
                          setActiveSession({ ...activeSession, action_items: next });
                          saveDraft({ action_items: next });
                        }}
                      />
                      <span
                        className={`flex-1 text-sm ${a.done ? 'line-through text-taupe' : ''}`}
                      >
                        {a.text}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-xl font-semibold">Sprint Retro</h2>
                    <p className="text-xs text-umber">
                      Confirm outings from your calendar and reflect together.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('retrospective')}
                    className="shrink-0 px-3 py-2 rounded-xl bg-terracotta-soft text-terracotta text-xs font-semibold cursor-pointer"
                  >
                    Triage →
                  </button>
                </div>

                {data.recentHighlights.length > 0 && (
                  <div className="p-3.5 rounded-2xl bg-ochre-soft/70 border border-ochre/30 space-y-1">
                    <div className="text-[11px] font-mono font-semibold uppercase text-ochre">
                      Recent Starred Highlights
                    </div>
                    {data.recentHighlights.slice(0, 3).map((h) => (
                      <div key={h.id} className="text-xs text-espresso">
                        <strong>★ {h.title}</strong> ({formatShortDate(h.date)})
                        {h.highlight_note ? ` — ${h.highlight_note}` : ''}
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-umber mb-1">
                      What went well?
                    </label>
                    <textarea
                      rows={4}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-strong text-sm"
                      placeholder="Favorite outings, good pacing..."
                      value={activeSession.went_well}
                      onChange={(e) =>
                        setActiveSession({ ...activeSession, went_well: e.target.value })
                      }
                      onBlur={() => saveDraft()}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-umber mb-1">
                      What should we tweak?
                    </label>
                    <textarea
                      rows={4}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-strong text-sm"
                      placeholder="Need more solo time? More cultural or outdoorsy outings?"
                      value={activeSession.could_improve}
                      onChange={(e) =>
                        setActiveSession({ ...activeSession, could_improve: e.target.value })
                      }
                      onBlur={() => saveDraft()}
                    />
                  </div>
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-xl font-semibold">
                      Plan {nextSprint.code}
                    </h2>
                    <p className="text-xs text-umber">
                      {formatShortDate(nextSprint.start_date)} –{' '}
                      {formatShortDate(nextSprint.end_date)} · Quota {nextSprint.quota_target}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenSchedule('', nextSprint.start_date)}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-linen border border-stone text-xs font-semibold cursor-pointer"
                  >
                    <CalendarPlus size={14} />
                    Book
                  </button>
                </div>

                <div>
                  <div className="text-xs font-semibold text-umber mb-2">
                    Tap an idea to schedule into {nextSprint.code}:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {freshIdeas.map((act) => (
                      <button
                        key={act.id}
                        type="button"
                        onClick={() => onOpenSchedule(act.title, nextSprint.start_date)}
                        className="px-3 py-1.5 rounded-full bg-linen border border-stone text-xs font-semibold hover:border-terracotta cursor-pointer"
                      >
                        + {act.title}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-umber mb-1">
                    Next Sprint Notes &amp; Commitments
                  </label>
                  <textarea
                    rows={4}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-strong text-sm"
                    placeholder="Jarla Time plan, weekend outings, solo blocks to protect..."
                    value={activeSession.next_sprint_plan}
                    onChange={(e) =>
                      setActiveSession({ ...activeSession, next_sprint_plan: e.target.value })
                    }
                    onBlur={() => saveDraft()}
                  />
                </div>
              </div>
            )}

            {/* Stepper Footer */}
            <div className="flex items-center justify-between gap-3 pt-4 border-t border-stone">
              <button
                type="button"
                disabled={step === 1}
                onClick={() => setStep((s) => Math.max(1, s - 1))}
                className="px-4 py-3 rounded-xl border border-stone-strong text-xs sm:text-sm font-semibold text-umber disabled:opacity-40 cursor-pointer"
              >
                ← Back
              </button>
              {step < 4 ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={async () => {
                    await saveDraft();
                    setStep((s) => Math.min(4, s + 1));
                  }}
                  className="px-5 py-3 rounded-xl bg-terracotta text-parchment text-xs sm:text-sm font-semibold active:scale-[0.98] transition cursor-pointer"
                >
                  Next Step →
                </button>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    saveDraft({ status: 'completed' }, 'Doing The Work session completed!')
                  }
                  className="inline-flex items-center gap-1.5 px-5 py-3 rounded-xl bg-sage text-parchment text-xs sm:text-sm font-semibold active:scale-[0.98] transition cursor-pointer"
                >
                  <CheckCircle2 size={16} />
                  Finish Session
                </button>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
