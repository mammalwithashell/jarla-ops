import {
  Bot,
  CheckCircle2,
  Cloud,
  ExternalLink,
  RefreshCw,
  Save,
  Smartphone,
  Unlink,
  UploadCloud,
} from 'lucide-react';
import { useState } from 'react';
import { api } from '../api';
import type { BootstrapData } from '../types';

interface SettingsViewProps {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export function SettingsView({ data, onRefresh, onNotify }: SettingsViewProps) {
  const [calendarId, setCalendarId] = useState(data.settings.calendarId);
  const [sheetId, setSheetId] = useState(data.settings.sheetId);
  const [sprintAnchorDate, setSprintAnchorDate] = useState(data.settings.sprintAnchorDate);
  const [sprintLengthDays, setSprintLengthDays] = useState(data.settings.sprintLengthDays);
  const [sprintsPerBlock, setSprintsPerBlock] = useState(data.settings.sprintsPerBlock);
  const [defaultQuota, setDefaultQuota] = useState(data.settings.defaultQuota);
  const [palletCleanserQuota, setPalletCleanserQuota] = useState(
    data.settings.palletCleanserQuota
  );
  const [monthlyVetoes, setMonthlyVetoes] = useState(data.settings.monthlyVetoes);
  const [noiseText, setNoiseText] = useState(data.settings.noiseKeywords.join(', '));

  // Automation controls
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(data.settings.autoSyncEnabled);
  const [autoSyncIntervalMinutes, setAutoSyncIntervalMinutes] = useState(
    data.settings.autoSyncIntervalMinutes
  );
  const [autoStampMarkers, setAutoStampMarkers] = useState(data.settings.autoStampMarkers);
  const [autoStampSprintsAhead, setAutoStampSprintsAhead] = useState(
    data.settings.autoStampSprintsAhead
  );
  const [autoWritebackSheet, setAutoWritebackSheet] = useState(data.settings.autoWritebackSheet);

  const [calendars, setCalendars] = useState<
    Array<{ id: string; summary: string; primary?: boolean }>
  >([]);
  const [syncingCal, setSyncingCal] = useState(false);
  const [syncingSheet, setSyncingSheet] = useState(false);
  const [pushingSheet, setPushingSheet] = useState(false);
  const [runningAuto, setRunningAuto] = useState(false);
  const [saving, setSaving] = useState(false);

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const noiseKeywords = noiseText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await api.updateSettings({
        calendarId: calendarId.trim(),
        sheetId: sheetId.trim(),
        sprintAnchorDate,
        sprintLengthDays: Number(sprintLengthDays),
        sprintsPerBlock: Number(sprintsPerBlock),
        defaultQuota: Number(defaultQuota),
        palletCleanserQuota: Number(palletCleanserQuota),
        monthlyVetoes: Number(monthlyVetoes),
        noiseKeywords,
        autoSyncEnabled,
        autoSyncIntervalMinutes: Number(autoSyncIntervalMinutes),
        autoStampMarkers,
        autoStampSprintsAhead: Number(autoStampSprintsAhead),
        autoWritebackSheet,
      });
      await onRefresh();
      onNotify('Settings & automation rules saved');
    } finally {
      setSaving(false);
    }
  }

  async function handleSyncCalendar() {
    setSyncingCal(true);
    try {
      const res = await api.syncCalendar();
      await onRefresh();
      onNotify(`Pulled ${res.synced} events from Google Calendar`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Calendar sync failed');
    } finally {
      setSyncingCal(false);
    }
  }

  async function handleSyncSheet() {
    setSyncingSheet(true);
    try {
      const res = await api.syncSheet();
      await onRefresh();
      onNotify(`Pulled Sheet (+${res.activities} activities, +${res.viewing} shows)`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Sheet pull failed');
    } finally {
      setSyncingSheet(false);
    }
  }

  async function handlePushSheet() {
    setPushingSheet(true);
    try {
      const res = await api.pushSheet();
      await onRefresh();
      onNotify(
        res.skipped
          ? 'Connect a Service Account or OAuth first to write back to Jarla Sheet'
          : `Wrote ${res.pushed.length} tabs back to Jarla Sheet!`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Sheet write-back failed');
    } finally {
      setPushingSheet(false);
    }
  }

  async function handleRunAutomation() {
    setRunningAuto(true);
    try {
      const res = await api.runAutomation();
      await onRefresh();
      onNotify(res.error ? `Error: ${res.error}` : res.summary || 'Automation cycle complete');
    } finally {
      setRunningAuto(false);
    }
  }

  const modeBadge =
    data.oauth.mode === 'service_account'
      ? { text: 'Service Account', cls: 'bg-sage-soft text-sage' }
      : data.oauth.mode === 'oauth'
        ? { text: 'OAuth Connected', cls: 'bg-sage-soft text-sage' }
        : { text: 'Local Snapshot', cls: 'bg-ochre-soft text-ochre' };

  return (
    <div className="space-y-4">
      <div>
        <div className="font-mono text-[11px] uppercase tracking-wider text-terracotta font-semibold">
          Service Account · Two-Way Sheets · Auto-Sync
        </div>
        <h1 className="text-2xl sm:text-3xl font-semibold mt-0.5">Sync &amp; Automation</h1>
      </div>

      {/* Google Connection & Sync */}
      <section className="bg-parchment border border-stone rounded-2xl p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cloud size={18} className="text-terracotta" />
            <h2 className="font-display text-lg font-semibold">Google Calendar &amp; Jarla Sheet</h2>
          </div>
          <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${modeBadge.cls}`}>
            {modeBadge.text}
          </span>
        </div>

        {data.oauth.connected ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-linen border border-stone">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 size={17} className="text-sage shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-semibold truncate">
                    {data.oauth.email || 'Connected'}
                  </div>
                  <div className="text-[11px] text-taupe">
                    {data.oauth.mode === 'service_account'
                      ? 'Service Account (never expires · hands-free)'
                      : 'Google OAuth 2.0'}
                  </div>
                </div>
              </div>
              {data.oauth.mode === 'oauth' && (
                <button
                  type="button"
                  onClick={async () => {
                    await api.disconnectGoogle();
                    await onRefresh();
                    onNotify('Disconnected Google account');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-parchment border border-stone text-xs font-semibold cursor-pointer"
                >
                  <Unlink size={13} />
                  Disconnect
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                disabled={syncingCal}
                onClick={handleSyncCalendar}
                className="py-2.5 px-3 rounded-xl bg-terracotta text-parchment text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw size={14} />
                {syncingCal ? 'Pulling...' : 'Pull Cal'}
              </button>
              <button
                type="button"
                disabled={syncingSheet}
                onClick={handleSyncSheet}
                className="py-2.5 px-3 rounded-xl bg-sage text-parchment text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw size={14} />
                {syncingSheet ? 'Pulling...' : 'Pull Sheet'}
              </button>
              <button
                type="button"
                disabled={pushingSheet}
                onClick={handlePushSheet}
                className="py-2.5 px-3 rounded-xl bg-indigo-soft text-indigo-ink text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <UploadCloud size={14} />
                {pushingSheet ? 'Writing...' : 'Push Sheet'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await api.listGoogleCalendars();
                    setCalendars(res.calendars);
                  } catch (err) {
                    onNotify(err instanceof Error ? err.message : 'Could not list calendars');
                  }
                }}
                className="py-2.5 px-3 rounded-xl bg-linen border border-stone text-xs font-semibold cursor-pointer"
              >
                Calendars
              </button>
            </div>

            {calendars.length > 0 && (
              <select
                className="w-full px-3 py-2.5 rounded-xl bg-white border border-stone-strong text-sm"
                value={calendarId}
                onChange={(e) => setCalendarId(e.target.value)}
              >
                {calendars.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.summary} {c.primary ? '(Primary)' : ''}
                  </option>
                ))}
              </select>
            )}
          </div>
        ) : (
          <div className="space-y-3 text-xs text-umber">
            <p className="leading-relaxed">
              <strong>Recommended (\$0, never expires):</strong> Create a Google Cloud Service
              Account, enable <strong>Calendar</strong> &amp; <strong>Sheets</strong> APIs, share
              your Jarla Calendar and Jarla Sheet with its email, and set{' '}
              <code className="font-mono text-espresso">GOOGLE_SERVICE_ACCOUNT_FILE</code> (or{' '}
              <code className="font-mono text-espresso">GOOGLE_SERVICE_ACCOUNT_JSON</code>) in{' '}
              <code className="font-mono text-espresso">.env</code>.
            </p>
            <div className="flex flex-wrap gap-2">
              <a
                href="/auth/google"
                className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-terracotta text-parchment text-xs font-semibold ${
                  data.oauth.configured ? '' : 'opacity-50 pointer-events-none'
                }`}
              >
                <ExternalLink size={14} />
                Or Connect via OAuth
              </a>
            </div>
          </div>
        )}
      </section>

      {/* Background Automation & Sheet Write-Back */}
      <section className="bg-parchment border border-stone rounded-2xl p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bot size={18} className="text-indigo-ink" />
            <div>
              <h2 className="font-display text-lg font-semibold">Hands-Free Automation</h2>
              <p className="text-xs text-umber">
                Keeps sprint markers stamped ahead and writes every edit back to Jarla Sheet.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={runningAuto}
            onClick={handleRunAutomation}
            className="shrink-0 px-3 py-2 rounded-xl bg-espresso text-parchment text-xs font-semibold cursor-pointer"
          >
            {runningAuto ? 'Running...' : 'Run Now'}
          </button>
        </div>

        {(data.settings.lastAutoSummary || data.settings.lastAutoError) && (
          <div className="p-3 rounded-xl bg-linen border border-stone text-xs">
            <div className="font-mono text-[11px] text-taupe">
              Last run:{' '}
              {data.settings.lastAutoRun
                ? new Date(data.settings.lastAutoRun).toLocaleString()
                : 'Not yet'}
            </div>
            {data.settings.lastAutoSummary && (
              <div className="text-espresso font-medium mt-0.5">
                {data.settings.lastAutoSummary}
              </div>
            )}
            {data.settings.lastAutoError && (
              <div className="text-terracotta font-medium mt-0.5">
                {data.settings.lastAutoError}
              </div>
            )}
          </div>
        )}

        <div className="space-y-2.5 text-sm">
          <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-linen border border-stone cursor-pointer">
            <div>
              <div className="font-semibold text-xs sm:text-sm">
                Auto-sync Calendar &amp; Sheet in background
              </div>
              <div className="text-[11px] text-umber">
                Pulls phone-added calendar events and Sheet edits automatically
              </div>
            </div>
            <input
              type="checkbox"
              className="w-4 h-4 accent-terracotta"
              checked={autoSyncEnabled}
              onChange={(e) => setAutoSyncEnabled(e.target.checked)}
            />
          </label>

          <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-linen border border-stone cursor-pointer">
            <div>
              <div className="font-semibold text-xs sm:text-sm">
                Auto-stamp upcoming B#S#WA / WB sprint markers
              </div>
              <div className="text-[11px] text-umber">
                Idempotently keeps the next {autoStampSprintsAhead} sprints labeled on Jarla
                Calendar
              </div>
            </div>
            <input
              type="checkbox"
              className="w-4 h-4 accent-terracotta"
              checked={autoStampMarkers}
              onChange={(e) => setAutoStampMarkers(e.target.checked)}
            />
          </label>

          <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-linen border border-stone cursor-pointer">
            <div>
              <div className="font-semibold text-xs sm:text-sm">
                Two-way write-back to Jarla Sheet
              </div>
              <div className="text-[11px] text-umber">
                Syncs your 5 tabs + auto-creates readable Outing Log, Doing The Work &amp; Sprints
                tabs
              </div>
            </div>
            <input
              type="checkbox"
              className="w-4 h-4 accent-sage"
              checked={autoWritebackSheet}
              onChange={(e) => setAutoWritebackSheet(e.target.checked)}
            />
          </label>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-xs font-semibold text-umber mb-1">
                Sync Interval (mins)
              </label>
              <input
                type="number"
                min={5}
                max={1440}
                className="w-full px-3 py-2 rounded-xl bg-white border border-stone-strong text-sm"
                value={autoSyncIntervalMinutes}
                onChange={(e) => setAutoSyncIntervalMinutes(Number(e.target.value))}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-umber mb-1">
                Stamp Sprints Ahead
              </label>
              <input
                type="number"
                min={1}
                max={12}
                className="w-full px-3 py-2 rounded-xl bg-white border border-stone-strong text-sm"
                value={autoStampSprintsAhead}
                onChange={(e) => setAutoStampSprintsAhead(Number(e.target.value))}
              />
            </div>
          </div>
        </div>
      </section>

      {/* PWA Install Card */}
      <section className="bg-parchment border border-stone rounded-2xl p-4 flex items-start gap-3">
        <span className="p-2.5 rounded-xl bg-terracotta-soft text-terracotta shrink-0">
          <Smartphone size={18} />
        </span>
        <div>
          <h2 className="font-display text-base font-semibold">Install on Your Phone (PWA)</h2>
          <p className="text-xs text-umber mt-0.5 leading-relaxed">
            Once hosted over HTTPS on DigitalOcean, open Jarla Ops on your phones and choose{' '}
            <strong>Add to Home Screen</strong> (iOS Safari) or <strong>Install App</strong>{' '}
            (Android Chrome/Firefox).
          </p>
        </div>
      </section>

      {/* Sprint Rules & Source IDs */}
      <section className="bg-parchment border border-stone rounded-2xl p-4 sm:p-5">
        <h2 className="font-display text-lg font-semibold mb-3.5">Sprint Rules &amp; Source IDs</h2>
        <form className="space-y-3" onSubmit={handleSaveSettings}>
          <div>
            <label className="block text-xs font-semibold text-umber mb-1">
              Jarla Calendar ID
            </label>
            <input
              className="w-full px-3 py-2.5 rounded-xl bg-white border border-stone-strong font-mono text-xs"
              value={calendarId}
              onChange={(e) => setCalendarId(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-umber mb-1">
              Jarla Sheet ID
            </label>
            <input
              className="w-full px-3 py-2.5 rounded-xl bg-white border border-stone-strong font-mono text-xs"
              value={sheetId}
              onChange={(e) => setSheetId(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-umber mb-1">
                Block 1 Start (B1S1WA)
              </label>
              <input
                type="date"
                className="w-full px-3 py-2 rounded-xl bg-white border border-stone-strong text-sm"
                value={sprintAnchorDate}
                onChange={(e) => setSprintAnchorDate(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-umber mb-1">
                Sprint Length (days)
              </label>
              <input
                type="number"
                className="w-full px-3 py-2 rounded-xl bg-white border border-stone-strong text-sm"
                value={sprintLengthDays}
                onChange={(e) => setSprintLengthDays(Number(e.target.value))}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-umber mb-1">
                Sprints / Block
              </label>
              <input
                type="number"
                className="w-full px-3 py-2 rounded-xl bg-white border border-stone-strong text-sm"
                value={sprintsPerBlock}
                onChange={(e) => setSprintsPerBlock(Number(e.target.value))}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-umber mb-1">
                Vetoes / Sprint
              </label>
              <input
                type="number"
                className="w-full px-3 py-2 rounded-xl bg-white border border-stone-strong text-sm"
                value={monthlyVetoes}
                onChange={(e) => setMonthlyVetoes(Number(e.target.value))}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-umber mb-1">
                Regular Quota
              </label>
              <input
                type="number"
                className="w-full px-3 py-2 rounded-xl bg-white border border-stone-strong text-sm"
                value={defaultQuota}
                onChange={(e) => setDefaultQuota(Number(e.target.value))}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-umber mb-1">
                Cleanser Quota
              </label>
              <input
                type="number"
                className="w-full px-3 py-2 rounded-xl bg-white border border-stone-strong text-sm"
                value={palletCleanserQuota}
                onChange={(e) => setPalletCleanserQuota(Number(e.target.value))}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-umber mb-1">
              Auto-Hide Routine Keywords in Retro (comma-separated)
            </label>
            <textarea
              rows={2}
              className="w-full px-3 py-2 rounded-xl bg-white border border-stone-strong text-xs"
              value={noiseText}
              onChange={(e) => setNoiseText(e.target.value)}
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-3 rounded-xl bg-terracotta text-parchment text-sm font-semibold cursor-pointer"
          >
            <Save size={15} />
            {saving ? 'Saving...' : 'Save Settings & Automation'}
          </button>
        </form>
      </section>
    </div>
  );
}
