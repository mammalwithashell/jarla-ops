import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { AppShell } from './components/AppShell';
import { ScheduleSheet } from './components/ScheduleSheet';
import type { BootstrapData, TabId } from './types';
import { DoingTheWorkView } from './views/DoingTheWorkView';
import { HouseholdView } from './views/HouseholdView';
import { JarlaTimeView } from './views/JarlaTimeView';
import { RetrospectiveView } from './views/RetrospectiveView';
import { SettingsView } from './views/SettingsView';
import { SprintHubView } from './views/SprintHubView';

export function App() {
  const [data, setData] = useState<BootstrapData | null>(null);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<TabId>(() => {
    const params = new URLSearchParams(window.location.search);
    const t = params.get('tab') as TabId | null;
    return t || 'hub';
  });
  const [toast, setToast] = useState('');
  const [scheduleSheet, setScheduleSheet] = useState<{
    open: boolean;
    title: string;
    date: string;
  }>({ open: false, title: '', date: '' });

  const notify = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  const loadBootstrap = useCallback(async () => {
    try {
      const payload = await api.bootstrap();
      setData(payload);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Jarla Ops');
    }
  }, []);

  useEffect(() => {
    loadBootstrap();
    const params = new URLSearchParams(window.location.search);
    if (params.get('oauth') === 'connected') {
      notify('Google account connected!');
      window.history.replaceState({}, '', '/');
    }
  }, [loadBootstrap, notify]);

  function openSchedule(defaultTitle = '', defaultDate?: string) {
    setScheduleSheet({
      open: true,
      title: defaultTitle,
      date: defaultDate || data?.today || new Date().toISOString().slice(0, 10),
    });
  }

  if (error) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center p-6 text-center bg-linen">
        <h2 className="font-display text-xl font-semibold">Couldn&apos;t reach Jarla Ops API</h2>
        <p className="text-sm text-umber mt-1">{error}</p>
        <button
          type="button"
          onClick={loadBootstrap}
          className="mt-4 px-5 py-2.5 rounded-xl bg-terracotta text-parchment text-sm font-semibold cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-linen">
        <div className="font-display text-xl text-umber">Opening Jarla Ops…</div>
      </div>
    );
  }

  return (
    <>
      <AppShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        currentSprint={data.currentSprint}
        oauth={data.oauth}
        highlightsCount={data.recentHighlights.length}
        partnerA={data.settings.partnerA}
        partnerB={data.settings.partnerB}
      >
        {activeTab === 'hub' && (
          <SprintHubView
            data={data}
            onRefresh={loadBootstrap}
            onNavigate={setActiveTab}
            onOpenSchedule={openSchedule}
            onNotify={notify}
          />
        )}
        {activeTab === 'doing-the-work' && (
          <DoingTheWorkView
            data={data}
            onRefresh={loadBootstrap}
            onNavigate={setActiveTab}
            onOpenSchedule={openSchedule}
            onNotify={notify}
          />
        )}
        {activeTab === 'retrospective' && (
          <RetrospectiveView data={data} onRefresh={loadBootstrap} onNotify={notify} />
        )}
        {activeTab === 'jarla-time' && (
          <JarlaTimeView
            data={data}
            onRefresh={loadBootstrap}
            onOpenSchedule={openSchedule}
            onNotify={notify}
          />
        )}
        {activeTab === 'household' && (
          <HouseholdView data={data} onRefresh={loadBootstrap} onNotify={notify} />
        )}
        {activeTab === 'settings' && (
          <SettingsView data={data} onRefresh={loadBootstrap} onNotify={notify} />
        )}
      </AppShell>

      {scheduleSheet.open && (
        <ScheduleSheet
          defaultTitle={scheduleSheet.title}
          defaultDate={scheduleSheet.date}
          activities={data.activities}
          onClose={() => setScheduleSheet({ open: false, title: '', date: '' })}
          onCreated={async (msg) => {
            setScheduleSheet({ open: false, title: '', date: '' });
            await loadBootstrap();
            notify(msg);
          }}
        />
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-24 lg:bottom-6 left-1/2 -translate-x-1/2 lg:left-auto lg:translate-x-0 lg:right-6 z-50 px-4 py-2.5 rounded-xl bg-espresso text-parchment text-xs sm:text-sm font-medium shadow-lg whitespace-nowrap"
        >
          {toast}
        </div>
      )}
    </>
  );
}

export default App;
