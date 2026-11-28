import {
  CalendarDays,
  CheckCircle2,
  Coffee,
  HeartHandshake,
  Settings,
  Sparkles,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { OAuthStatus, Sprint, TabId } from '../types';
import { formatShortDate } from '../utils/dates';

interface AppShellProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  currentSprint: Sprint;
  oauth: OAuthStatus;
  highlightsCount: number;
  partnerA: string;
  partnerB: string;
  children: ReactNode;
}

const PRIMARY_TABS: Array<{
  id: TabId;
  label: string;
  shortLabel: string;
  icon: typeof CalendarDays;
}> = [
  { id: 'hub', label: 'Sprint & Calendar', shortLabel: 'Sprint', icon: CalendarDays },
  { id: 'doing-the-work', label: 'Doing The Work', shortLabel: 'Session', icon: HeartHandshake },
  { id: 'retrospective', label: 'Retrospective', shortLabel: 'Retro', icon: CheckCircle2 },
  { id: 'jarla-time', label: 'Jarla Time', shortLabel: 'Pick', icon: Sparkles },
  { id: 'household', label: 'Household & Tea', shortLabel: 'Home', icon: Coffee },
];

export function AppShell({
  activeTab,
  onSelectTab,
  currentSprint,
  oauth,
  highlightsCount,
  partnerA,
  partnerB,
  children,
}: AppShellProps) {
  const pct =
    currentSprint.quota_target > 0
      ? Math.min(
          100,
          Math.round((currentSprint.quota_completed / currentSprint.quota_target) * 100)
        )
      : 100;

  return (
    <div className="min-h-dvh bg-linen text-espresso lg:flex">
      {/* Desktop Sidebar Rail */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-sand border-r border-stone px-4 py-6 sticky top-0 h-dvh">
        <div className="flex items-center gap-3 px-2 pb-5">
          <div className="w-10 h-10 rounded-xl bg-terracotta text-parchment font-display font-bold text-xl grid place-items-center shadow-sm">
            J
          </div>
          <div>
            <div className="font-display font-semibold text-lg leading-tight">Jarla Ops</div>
            <div className="text-xs text-taupe">
              {partnerA} &amp; {partnerB}
            </div>
          </div>
        </div>

        <div className="bg-parchment border border-stone rounded-2xl p-3.5 mb-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs font-semibold">
              {currentSprint.code}
              {currentSprint.current_week ? ` · W${currentSprint.current_week}` : ''}
            </span>
            <span
              className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                currentSprint.sprint_type === 'pallet_cleanser'
                  ? 'bg-indigo-soft text-indigo-ink'
                  : 'bg-terracotta-soft text-terracotta'
              }`}
            >
              {currentSprint.sprint_type === 'pallet_cleanser' ? 'Cleanser' : 'Regular'}
            </span>
          </div>
          <div className="text-xs text-taupe mt-1">
            {formatShortDate(currentSprint.start_date)} – {formatShortDate(currentSprint.end_date)}
          </div>
          <div className="h-1.5 rounded-full bg-sand overflow-hidden mt-2.5">
            <div
              className="h-full rounded-full bg-sage transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="flex justify-between text-[11px] text-umber mt-1.5">
            <span>Sprint quota</span>
            <strong className="font-mono">
              {currentSprint.quota_completed}/{currentSprint.quota_target}
            </strong>
          </div>
        </div>

        <nav className="flex flex-col gap-1 flex-1" aria-label="Main navigation">
          {PRIMARY_TABS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ${
                  active
                    ? 'bg-parchment text-espresso font-semibold border border-stone shadow-xs'
                    : 'text-umber hover:bg-parchment/60 border border-transparent'
                }`}
              >
                <Icon size={18} className={active ? 'text-terracotta' : ''} />
                <span>{item.label}</span>
                {item.id === 'retrospective' && highlightsCount > 0 && (
                  <span className="ml-auto font-mono text-[11px] px-2 py-0.5 rounded-full bg-ochre-soft text-ochre font-semibold">
                    ★ {highlightsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={() => onSelectTab('settings')}
          className={`mt-4 flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
            activeTab === 'settings'
              ? 'bg-parchment border-stone text-espresso shadow-xs'
              : 'bg-parchment/60 border-transparent text-umber hover:bg-parchment'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${oauth.connected ? 'bg-sage' : 'bg-ochre'}`}
          />
          <span className="flex-1 text-left">
            {oauth.connected ? 'Google Live Sync' : 'Sync & Settings'}
          </span>
          <Settings size={15} />
        </button>
      </aside>

      {/* Mobile Sticky Top Header */}
      <div className="lg:hidden sticky top-0 z-30 pt-safe bg-parchment/92 backdrop-blur-md border-b border-stone">
        <div className="flex items-center justify-between gap-2 px-4 h-14">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-terracotta text-parchment font-display font-bold text-base grid place-items-center shrink-0">
              J
            </div>
            <div className="min-w-0">
              <div className="font-display font-semibold text-base leading-none">Jarla Ops</div>
              <div className="flex items-center gap-1.5 text-[11px] text-umber font-mono mt-0.5">
                <span>
                  {currentSprint.code}
                  {currentSprint.current_week ? `·W${currentSprint.current_week}` : ''}
                </span>
                <span className="text-stone-strong">•</span>
                <span className="text-sage font-semibold">
                  {currentSprint.quota_completed}/{currentSprint.quota_target} quota
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onSelectTab('settings')}
            aria-label="Sync and settings"
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-semibold border transition ${
              activeTab === 'settings'
                ? 'bg-terracotta text-parchment border-terracotta'
                : 'bg-linen border-stone text-umber'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${oauth.connected ? 'bg-sage' : 'bg-ochre'}`}
            />
            <Settings size={15} />
          </button>
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 min-w-0 max-w-4xl w-full mx-auto px-4 pt-4 pb-28 lg:px-10 lg:py-8 lg:pb-12">
        {children}
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile bottom navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-parchment/95 backdrop-blur-md border-t border-stone pb-safe"
      >
        <div className="grid grid-cols-5 max-w-lg mx-auto px-1 pt-1.5">
          {PRIMARY_TABS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition ${
                  active ? 'text-terracotta' : 'text-taupe'
                }`}
              >
                <div
                  className={`px-3 py-1 rounded-full transition ${
                    active ? 'bg-terracotta-soft' : ''
                  }`}
                >
                  <Icon size={20} strokeWidth={active ? 2.4 : 1.9} />
                </div>
                <span className="text-[11px] font-semibold leading-none mt-0.5">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
