import { Star } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api';
import type { ActivityItem } from '../types';
import { BottomSheet } from './BottomSheet';

interface AddOutingSheetProps {
  defaultDate: string;
  activities: ActivityItem[];
  onClose: () => void;
  onAdded: () => void;
}

export function AddOutingSheet({
  defaultDate,
  activities,
  onClose,
  onAdded,
}: AddOutingSheetProps) {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(defaultDate);
  const [outingType, setOutingType] = useState('date');
  const [countsTowardQuota, setCountsTowardQuota] = useState(true);
  const [isHighlight, setIsHighlight] = useState(true);
  const [highlightNote, setHighlightNote] = useState('');
  const [location, setLocation] = useState('');
  const [linkedActivityId, setLinkedActivityId] = useState('');
  const [saving, setSaving] = useState(false);

  function handleActivityLink(id: string) {
    setLinkedActivityId(id);
    const match = activities.find((a) => a.id === id);
    if (match && !title.trim()) setTitle(match.title);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !date) return;
    setSaving(true);
    try {
      await api.addMissingOuting({
        title: title.trim(),
        date,
        outingType,
        countsTowardQuota,
        isHighlight,
        highlightNote: highlightNote.trim(),
        location: location.trim(),
        activityBankItemId: linkedActivityId || null,
      });
      onAdded();
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet
      title="Add Missing Outing"
      subtitle="Log something spontaneous that never made it onto the calendar."
      onClose={onClose}
    >
      <form className="space-y-3.5" onSubmit={handleSubmit}>
        <div>
          <label className="block text-xs font-semibold text-umber mb-1" htmlFor="miss-title">
            What did you do?
          </label>
          <input
            id="miss-title"
            className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-strong text-sm focus:outline-none focus:border-terracotta"
            placeholder="Spontaneous tacos & walk, cozy movie night..."
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-umber mb-1" htmlFor="miss-date">
              Date
            </label>
            <input
              id="miss-date"
              type="date"
              className="w-full px-3 py-2.5 rounded-xl bg-white border border-stone-strong text-sm"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-umber mb-1" htmlFor="miss-type">
              Type
            </label>
            <select
              id="miss-type"
              className="w-full px-3 py-2.5 rounded-xl bg-white border border-stone-strong text-sm"
              value={outingType}
              onChange={(e) => setOutingType(e.target.value)}
            >
              <option value="date">2-Person Date</option>
              <option value="jarla_time">Jarla Time</option>
              <option value="friend_swap">Friend Swap</option>
              <option value="at_home">At Home</option>
              <option value="trip">Weekend / Trip</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-umber mb-1" htmlFor="miss-bank">
            Link to Activity Bank (optional)
          </label>
          <select
            id="miss-bank"
            className="w-full px-3 py-2.5 rounded-xl bg-white border border-stone-strong text-sm"
            value={linkedActivityId}
            onChange={(e) => handleActivityLink(e.target.value)}
          >
            <option value="">None / Custom outing</option>
            {activities.map((a) => (
              <option key={a.id} value={a.id}>
                [{a.category}] {a.title}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-umber mb-1" htmlFor="miss-loc">
            Location (optional)
          </label>
          <input
            id="miss-loc"
            className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-strong text-sm"
            placeholder="Where did you go?"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-sm font-medium cursor-pointer">
            <input
              type="checkbox"
              className="w-4 h-4 accent-sage"
              checked={countsTowardQuota}
              onChange={(e) => setCountsTowardQuota(e.target.checked)}
            />
            Counts for quota
          </label>
          <button
            type="button"
            onClick={() => setIsHighlight((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
              isHighlight
                ? 'bg-ochre-soft border-ochre text-ochre'
                : 'bg-white border-stone-strong text-umber'
            }`}
          >
            <Star size={14} fill={isHighlight ? 'currentColor' : 'none'} />
            {isHighlight ? 'Starred Highlight' : 'Star Highlight'}
          </button>
        </div>

        <div>
          <label className="block text-xs font-semibold text-umber mb-1" htmlFor="miss-note">
            Memory / Highlight Note
          </label>
          <textarea
            id="miss-note"
            rows={2}
            className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-strong text-sm"
            placeholder="What made it great? Inside jokes, favorite part..."
            value={highlightNote}
            onChange={(e) => setHighlightNote(e.target.value)}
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
            {saving ? 'Saving...' : 'Save Outing'}
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
