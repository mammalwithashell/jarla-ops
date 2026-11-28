import { useState } from 'react';
import { api } from '../api';
import type { ActivityItem } from '../types';
import { BottomSheet } from './BottomSheet';

interface ScheduleSheetProps {
  defaultTitle?: string;
  defaultDate: string;
  activities: ActivityItem[];
  onClose: () => void;
  onCreated: (message: string) => void;
}

export function ScheduleSheet({
  defaultTitle = '',
  defaultDate,
  activities,
  onClose,
  onCreated,
}: ScheduleSheetProps) {
  const [summary, setSummary] = useState(defaultTitle);
  const [date, setDate] = useState(defaultDate);
  const [startHour, setStartHour] = useState('19:00');
  const [endHour, setEndHour] = useState('21:30');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [colorId, setColorId] = useState('5');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!summary.trim() || !date) return;
    setSaving(true);
    try {
      const res = await api.createCalendarEvent({
        summary: summary.trim(),
        location: location.trim(),
        description: description.trim(),
        startTime: `${date}T${startHour}:00-06:00`,
        endTime: `${date}T${endHour}:00-06:00`,
        colorId,
      });
      onCreated(
        res.syncedToGoogle
          ? `Scheduled "${summary.trim()}" to Google Calendar`
          : `Added "${summary.trim()}" to Sprint Calendar`
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet
      title="Schedule an Outing"
      subtitle="Add a date, Jarla Time plan, or group hang to your sprint."
      onClose={onClose}
    >
      <form className="space-y-3.5" onSubmit={handleSubmit}>
        <div>
          <label className="block text-xs font-semibold text-umber mb-1" htmlFor="sched-title">
            Outing or Activity
          </label>
          <input
            id="sched-title"
            list="activity-bank-list"
            className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-strong text-sm focus:outline-none focus:border-terracotta"
            placeholder="Comedy Club!, Escape Room, Doce Mesa..."
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            required
          />
          <datalist id="activity-bank-list">
            {activities.map((a) => (
              <option key={a.id} value={a.title}>
                {a.category}
              </option>
            ))}
          </datalist>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-umber mb-1" htmlFor="sched-date">
              Date
            </label>
            <input
              id="sched-date"
              type="date"
              className="w-full px-3 py-2.5 rounded-xl bg-white border border-stone-strong text-sm"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-umber mb-1" htmlFor="sched-type">
              Color / Vibe
            </label>
            <select
              id="sched-type"
              className="w-full px-3 py-2.5 rounded-xl bg-white border border-stone-strong text-sm"
              value={colorId}
              onChange={(e) => setColorId(e.target.value)}
            >
              <option value="5">Outing / Social</option>
              <option value="9">Special Date</option>
              <option value="">Jarla Default</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-umber mb-1" htmlFor="sched-start">
              Start
            </label>
            <input
              id="sched-start"
              type="time"
              className="w-full px-3 py-2.5 rounded-xl bg-white border border-stone-strong text-sm"
              value={startHour}
              onChange={(e) => setStartHour(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-umber mb-1" htmlFor="sched-end">
              End
            </label>
            <input
              id="sched-end"
              type="time"
              className="w-full px-3 py-2.5 rounded-xl bg-white border border-stone-strong text-sm"
              value={endHour}
              onChange={(e) => setEndHour(e.target.value)}
              required
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-umber mb-1" htmlFor="sched-loc">
            Location (optional)
          </label>
          <input
            id="sched-loc"
            className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-strong text-sm"
            placeholder="Venue, park, or address"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-umber mb-1" htmlFor="sched-desc">
            Notes / Itinerary
          </label>
          <textarea
            id="sched-desc"
            rows={2}
            className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-strong text-sm"
            placeholder="Tickets, prep, backup plan..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div className="flex gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-3 rounded-xl border border-stone-strong text-sm font-semibold text-umber cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex-1 py-3 rounded-xl bg-terracotta text-parchment text-sm font-semibold active:scale-[0.99] transition disabled:opacity-50 cursor-pointer"
          >
            {saving ? 'Scheduling...' : 'Add to Calendar'}
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
