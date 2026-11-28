import { Coffee, Plus, ShoppingBag, Snowflake, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api';
import type { BootstrapData, PurchaseItem } from '../types';

interface HouseholdViewProps {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export function HouseholdView({ data, onRefresh, onNotify }: HouseholdViewProps) {
  const [tab, setTab] = useState<'freezer' | 'purchases' | 'tea'>('freezer');
  const [freezerText, setFreezerText] = useState('');
  const [purchaseText, setPurchaseText] = useState('');
  const [purchasePriority, setPurchasePriority] = useState<'low' | 'medium' | 'high'>('medium');

  const [teaName, setTeaName] = useState('');
  const [teaType, setTeaType] = useState('');
  const [teaDelivery, setTeaDelivery] = useState('Loose Leaf');
  const [teaCaffeine, setTeaCaffeine] = useState('Medium');
  const [teaFlavor, setTeaFlavor] = useState('');

  async function addFreezer(e: React.FormEvent) {
    e.preventDefault();
    if (!freezerText.trim()) return;
    await api.addFreezer({ item: freezerText.trim() });
    setFreezerText('');
    await onRefresh();
    onNotify('Added to Freezer Contents');
  }

  async function addPurchase(e: React.FormEvent) {
    e.preventDefault();
    if (!purchaseText.trim()) return;
    await api.addPurchase({ item: purchaseText.trim(), priority: purchasePriority });
    setPurchaseText('');
    await onRefresh();
    onNotify('Added to Purchases');
  }

  async function cyclePurchaseStatus(p: PurchaseItem) {
    const order: PurchaseItem['status'][] = ['wishlist', 'planned', 'bought'];
    const next = order[(order.indexOf(p.status) + 1) % order.length];
    await api.updatePurchase(p.id, { status: next });
    await onRefresh();
  }

  async function addTea(e: React.FormEvent) {
    e.preventDefault();
    if (!teaName.trim()) return;
    await api.addTea({
      name: teaName.trim(),
      tea_type: teaType.trim(),
      delivery_method: teaDelivery,
      caffeine: teaCaffeine,
      flavor_profile: teaFlavor.trim(),
    });
    setTeaName('');
    setTeaType('');
    setTeaFlavor('');
    await onRefresh();
    onNotify(`Added "${teaName.trim()}" to Tea Catalog`);
  }

  return (
    <div className="space-y-4">
      <div>
        <div className="font-mono text-[11px] uppercase tracking-wider text-terracotta font-semibold">
          Jarla Sheet · Household Tabs
        </div>
        <h1 className="text-2xl sm:text-3xl font-semibold mt-0.5">Household &amp; Tea</h1>
      </div>

      {/* 3-way mobile pill switcher */}
      <div className="grid grid-cols-3 p-1 rounded-2xl bg-sand border border-stone">
        <button
          type="button"
          onClick={() => setTab('freezer')}
          className={`py-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
            tab === 'freezer' ? 'bg-parchment text-espresso shadow-xs' : 'text-umber'
          }`}
        >
          <Snowflake size={14} />
          Freezer
        </button>
        <button
          type="button"
          onClick={() => setTab('purchases')}
          className={`py-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
            tab === 'purchases' ? 'bg-parchment text-espresso shadow-xs' : 'text-umber'
          }`}
        >
          <ShoppingBag size={14} />
          Gear
        </button>
        <button
          type="button"
          onClick={() => setTab('tea')}
          className={`py-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
            tab === 'tea' ? 'bg-parchment text-espresso shadow-xs' : 'text-umber'
          }`}
        >
          <Coffee size={14} />
          {data.settings.partnerB}&apos;s Tea
        </button>
      </div>

      {tab === 'freezer' && (
        <section className="bg-parchment border border-stone rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold">Freezer Contents</h2>
            <span className="text-xs text-taupe">
              {data.freezer.filter((f) => f.in_stock).length} in stock
            </span>
          </div>
          <form onSubmit={addFreezer} className="flex gap-2">
            <input
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-white border border-stone-strong text-sm"
              placeholder="Add freezer item..."
              value={freezerText}
              onChange={(e) => setFreezerText(e.target.value)}
            />
            <button
              type="submit"
              className="px-4 py-2.5 rounded-xl bg-terracotta text-parchment text-xs font-semibold cursor-pointer"
            >
              <Plus size={16} />
            </button>
          </form>
          <div className="space-y-2">
            {data.freezer.map((f) => (
              <div
                key={f.id}
                className="flex items-center gap-3 p-3 rounded-xl bg-linen border border-stone"
              >
                <input
                  type="checkbox"
                  className="w-4 h-4 accent-sage"
                  checked={!f.in_stock}
                  onChange={async () => {
                    await api.updateFreezer(f.id, { in_stock: f.in_stock ? 0 : 1 });
                    await onRefresh();
                  }}
                />
                <span
                  className={`flex-1 text-sm font-medium ${
                    !f.in_stock ? 'line-through text-taupe' : ''
                  }`}
                >
                  {f.item}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                    f.in_stock ? 'bg-sage-soft text-sage' : 'bg-sand text-taupe'
                  }`}
                >
                  {f.in_stock ? 'In Stock' : 'Used'}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    await api.deleteFreezer(f.id);
                    await onRefresh();
                  }}
                  className="p-1 text-taupe hover:text-terracotta cursor-pointer"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {tab === 'purchases' && (
        <section className="bg-parchment border border-stone rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold">Shared Gear &amp; Purchases</h2>
            <span className="text-xs text-taupe">{data.purchases.length} items</span>
          </div>
          <form onSubmit={addPurchase} className="flex gap-2">
            <input
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-white border border-stone-strong text-sm"
              placeholder="Add gear or wishlist item..."
              value={purchaseText}
              onChange={(e) => setPurchaseText(e.target.value)}
            />
            <select
              className="px-2.5 py-2.5 rounded-xl bg-white border border-stone-strong text-xs font-semibold"
              value={purchasePriority}
              onChange={(e) =>
                setPurchasePriority(e.target.value as 'low' | 'medium' | 'high')
              }
            >
              <option value="high">High</option>
              <option value="medium">Med</option>
              <option value="low">Low</option>
            </select>
            <button
              type="submit"
              className="px-3.5 py-2.5 rounded-xl bg-terracotta text-parchment text-xs font-semibold cursor-pointer"
            >
              <Plus size={16} />
            </button>
          </form>
          <div className="space-y-2">
            {data.purchases.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-2 p-3 rounded-xl bg-linen border border-stone"
              >
                <span
                  className={`text-sm font-medium ${
                    p.status === 'bought' ? 'line-through text-taupe' : ''
                  }`}
                >
                  {p.item}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => cyclePurchaseStatus(p)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                      p.status === 'bought'
                        ? 'bg-sage-soft text-sage'
                        : p.status === 'planned'
                          ? 'bg-ochre-soft text-ochre'
                          : 'bg-terracotta-soft text-terracotta'
                    }`}
                  >
                    {p.status}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.deletePurchase(p.id);
                      await onRefresh();
                    }}
                    className="p-1 text-taupe hover:text-terracotta cursor-pointer"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {tab === 'tea' && (
        <section className="bg-parchment border border-stone rounded-2xl p-4 space-y-4">
          <div>
            <h2 className="font-display text-lg font-semibold">
              {data.settings.partnerB}&apos;s Tea Catalog
            </h2>
            <p className="text-xs text-umber">
              Synced with your Jarla Sheet columns (Name, Type, Delivery, Caffeine, Flavor).
            </p>
          </div>

          <form onSubmit={addTea} className="space-y-2.5">
            <input
              className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-strong text-sm"
              placeholder="Tea name (e.g. Earl Grey Crème)"
              value={teaName}
              onChange={(e) => setTeaName(e.target.value)}
              required
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                className="px-3 py-2 rounded-xl bg-white border border-stone-strong text-xs"
                placeholder="Type (Oolong...)"
                value={teaType}
                onChange={(e) => setTeaType(e.target.value)}
              />
              <select
                className="px-2.5 py-2 rounded-xl bg-white border border-stone-strong text-xs"
                value={teaDelivery}
                onChange={(e) => setTeaDelivery(e.target.value)}
              >
                <option value="Loose Leaf">Loose Leaf</option>
                <option value="Sachet / Bag">Sachet / Bag</option>
                <option value="Matcha / Powder">Matcha</option>
                <option value="Cold Brew">Cold Brew</option>
              </select>
              <select
                className="px-2.5 py-2 rounded-xl bg-white border border-stone-strong text-xs"
                value={teaCaffeine}
                onChange={(e) => setTeaCaffeine(e.target.value)}
              >
                <option value="None">No Caffeine</option>
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
              </select>
            </div>
            <div className="flex gap-2">
              <input
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-white border border-stone-strong text-sm"
                placeholder="Flavor profile (floral, citrus, malty...)"
                value={teaFlavor}
                onChange={(e) => setTeaFlavor(e.target.value)}
              />
              <button
                type="submit"
                className="px-4 py-2.5 rounded-xl bg-plum text-parchment text-xs font-semibold cursor-pointer"
              >
                Add Tea
              </button>
            </div>
          </form>

          {data.teas.length === 0 ? (
            <div className="text-center py-6 text-xs text-taupe">
              Ready for your first tea entry!
            </div>
          ) : (
            <div className="space-y-2">
              {data.teas.map((t) => (
                <div
                  key={t.id}
                  className="p-3.5 rounded-xl bg-linen border border-stone flex items-start justify-between gap-2"
                >
                  <div>
                    <div className="font-display font-semibold text-base">{t.name}</div>
                    <div className="flex flex-wrap gap-1.5 mt-1 text-[11px]">
                      {t.tea_type && (
                        <span className="px-2 py-0.5 rounded-full bg-parchment border border-stone">
                          {t.tea_type}
                        </span>
                      )}
                      {t.delivery_method && (
                        <span className="px-2 py-0.5 rounded-full bg-parchment border border-stone">
                          {t.delivery_method}
                        </span>
                      )}
                      {t.caffeine && (
                        <span className="px-2 py-0.5 rounded-full bg-plum-soft text-plum font-semibold">
                          {t.caffeine}
                        </span>
                      )}
                    </div>
                    {t.flavor_profile && (
                      <div className="text-xs text-umber mt-1">{t.flavor_profile}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.deleteTea(t.id);
                      await onRefresh();
                    }}
                    className="p-1 text-taupe hover:text-terracotta cursor-pointer"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
