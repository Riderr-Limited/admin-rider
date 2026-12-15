'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Save, Calculator, RotateCcw } from 'lucide-react';
import { api } from '@/lib/api';
import { Card, Field, Notice, LoadingBlock, MiniStat, inputCls, btnPrimary, btnSecondary, money, fmtDateTime, errorText } from './ui';

type Num = { key: string; label: string; min: number; max: number; step?: number; unit?: string; hint: string };

const RATES: Num[] = [
  { key: 'baseFare', label: 'Base fare', min: 0, max: 1_000_000, unit: '₦', hint: 'Charged on every delivery' },
  { key: 'pricePerKm', label: 'Price per km', min: 0, max: 100_000, unit: '₦', hint: 'Per charged km' },
  { key: 'minimumFare', label: 'Minimum fare', min: 0, max: 1_000_000, unit: '₦', hint: 'The lowest fee' },
  { key: 'pricePerKg', label: 'Price per kg', min: 0, max: 100_000, unit: '₦', hint: 'Per kg above the free weight' },
  { key: 'freeWeightKg', label: 'Free weight', min: 0, max: 1_000, unit: 'kg', hint: 'Kilograms included in the fee' },
  { key: 'roundTo', label: 'Round up to', min: 1, max: 1_000, unit: '₦', hint: 'The fee is rounded up to a multiple of this' },
];
const DISTANCE: Num[] = [
  { key: 'distanceMultiplier', label: 'Distance multiplier', min: 1, max: 3, step: 0.05, hint: '1 = pure straight line; about 1.3 approximates road distance' },
  { key: 'minDistanceMeters', label: 'Minimum distance', min: 0, max: 10_000, unit: 'm', hint: 'Closer than this, quotes fail (LOCATIONS_TOO_CLOSE)' },
  { key: 'maxDistanceKm', label: 'Maximum distance', min: 1, max: 2_000, unit: 'km', hint: 'Further than this after the multiplier, quotes fail (DISTANCE_TOO_LONG)' },
  { key: 'averageSpeedKmh', label: 'Average speed', min: 1, max: 200, unit: 'km/h', hint: 'For the delivery time estimate' },
];
const ITEM_TYPES = ['parcel', 'document', 'fragile', 'electronic', 'perishable', 'furniture'];
const ALL = [...RATES, ...DISTANCE];

type Form = Record<string, string>;

const toForm = (p: any) => {
  const f: Record<string, string> = {};
  ALL.forEach((r) => { f[r.key] = p?.[r.key] == null ? '' : String(p[r.key]); });
  ITEM_TYPES.forEach((t) => { f[`item:${t}`] = String(p?.itemSurcharges?.[t] ?? 0); });
  return f as Form;
};

function NumField({ r, value, changed, onChange }: { r: Num; value: string; changed: boolean; onChange: (v: string) => void }) {
  const n = Number(value);
  const bad = value.trim() === '' || !Number.isFinite(n) || n < r.min || n > r.max;
  return (
    <Field label={`${r.label}${r.unit ? ` (${r.unit})` : ''}${changed ? ' •' : ''}`} hint={bad ? `Must be ${r.min.toLocaleString()} to ${r.max.toLocaleString()}` : r.hint}>
      <input type="number" min={r.min} max={r.max} step={r.step ?? 1} value={value} onChange={(e) => onChange(e.target.value)}
        className={`${inputCls} ${bad ? '!border-red-400 !ring-red-200' : changed ? '!border-blue-400' : ''}`} />
    </Field>
  );
}

/** Merchant API delivery rates (straight-line distance). The customer app keeps its own pricing. */
export default function MerchantPricing() {
  const [saved, setSaved] = useState<any | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'green' | 'red'; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.getMerchantPricing();
      setSaved(res.data);
      setForm(toForm(res.data));
    } catch (e) {
      setNotice({ tone: 'red', text: errorText(e) });
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const original = useMemo(() => (saved ? toForm(saved) : null), [saved]);
  const changedKeys = useMemo(() => (form && original ? Object.keys(form).filter((k) => Number(form[k]) !== Number(original[k])) : []), [form, original]);

  const invalid = useMemo(() => {
    if (!form) return true;
    const badRate = ALL.some((r) => { const v = form[r.key]; const n = Number(v); return v.trim() === '' || !Number.isFinite(n) || n < r.min || n > r.max; });
    const badItem = ITEM_TYPES.some((t) => { const v = form[`item:${t}`]; const n = Number(v); return v.trim() === '' || !Number.isFinite(n) || n < 0 || n > 1_000_000; });
    return badRate || badItem;
  }, [form]);

  const save = async () => {
    if (!form) return;
    const body: Record<string, unknown> = {};
    const items: Record<string, number> = {};
    changedKeys.forEach((k) => {
      if (k.startsWith('item:')) items[k.slice(5)] = Number(form[k]);
      else body[k] = Number(form[k]);
    });
    if (Object.keys(items).length) body.itemSurcharges = items;
    setSaving(true);
    try {
      const res = await api.updateMerchantPricing(body);
      setSaved(res.data);
      setForm(toForm(res.data));
      setNotice({ tone: 'green', text: 'Rates saved. New quotes use them within 30 seconds; quotes already given keep their fee.' });
    } catch (e) {
      setNotice({ tone: 'red', text: errorText(e) });
    } finally {
      setSaving(false);
    }
  };

  if (!form) return notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : <LoadingBlock />;

  const set = (k: string) => (v: string) => setForm((f) => ({ ...(f as Form), [k]: v }));

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
      <div className="xl:col-span-2 space-y-4">
        {notice && <Notice tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</Notice>}

        <Card className="p-4 sm:p-5">
          <p className="text-sm text-gray-600 mb-3">
            Merchant API deliveries are priced by straight-line distance. The customer app keeps its own pricing.
          </p>
          <pre className="text-xs bg-gray-50 rounded-xl p-3 overflow-x-auto text-gray-700 mb-4">{`km  = straight-line km × distance multiplier
fee = max(minimum fare,
          base fare + km × price per km
          + max(0, weight − free weight) × price per kg
          + item surcharge)
then rounded up to a multiple of "round up to"`}</pre>

          <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wide mb-3">Fees</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
            {RATES.map((r) => <NumField key={r.key} r={r} value={form[r.key]} changed={changedKeys.includes(r.key)} onChange={set(r.key)} />)}
          </div>

          <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wide mb-3">Item surcharges (₦)</h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mb-6">
            {ITEM_TYPES.map((t) => (
              <NumField key={t} r={{ key: t, label: t[0].toUpperCase() + t.slice(1), min: 0, max: 1_000_000, hint: 'Added to the fee' }}
                value={form[`item:${t}`]} changed={changedKeys.includes(`item:${t}`)} onChange={set(`item:${t}`)} />
            ))}
          </div>

          <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wide mb-3">Distance and timing</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {DISTANCE.map((r) => <NumField key={r.key} r={r} value={form[r.key]} changed={changedKeys.includes(r.key)} onChange={set(r.key)} />)}
          </div>
        </Card>

        <div className="flex flex-wrap items-center gap-2 sticky bottom-0 bg-gray-50/90 backdrop-blur py-3">
          <button onClick={save} disabled={saving || invalid || changedKeys.length === 0} className={btnPrimary}>
            <Save className="w-4 h-4" /> {saving ? 'Saving…' : changedKeys.length ? `Save ${changedKeys.length} change${changedKeys.length === 1 ? '' : 's'}` : 'Save'}
          </button>
          {changedKeys.length > 0 && <button onClick={() => original && setForm(original)} className={btnSecondary}><RotateCcw className="w-4 h-4" /> Undo changes</button>}
          {saved?.updatedAt && <span className="text-xs text-gray-500 sm:ml-auto">Last changed {fmtDateTime(saved.updatedAt)}</span>}
        </div>
      </div>

      <Preview unsaved={changedKeys.length > 0} savedAt={saved?.updatedAt} />
    </div>
  );
}

function Preview({ unsaved, savedAt }: { unsaved: boolean; savedAt?: string }) {
  const [km, setKm] = useState('5');
  const [weight, setWeight] = useState('1');
  const [itemType, setItemType] = useState('parcel');
  const [result, setResult] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const run = useCallback(async () => {
    const k = Number(km), w = Number(weight);
    if (!Number.isFinite(k) || k < 0 || k > 2000) { setError('Km must be 0 to 2,000'); return; }
    setLoading(true);
    setError(null);
    try {
      const res = await api.previewMerchantPricing({ km: k, weight: Number.isFinite(w) && weight.trim() ? w : undefined, itemType });
      setResult(res.data);
    } catch (e) {
      setError(errorText(e));
      setResult(null);
    } finally {
      setLoading(false);
    }
  }, [km, weight, itemType]);

  // Re-run after a save so the preview reflects the new rates.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { run(); }, [savedAt]);

  const fee = result?.fee ?? {};
  return (
    <div>
      <Card className="p-4 sm:p-5 xl:sticky xl:top-4">
        <h3 className="font-bold text-gray-900 flex items-center gap-2 mb-1"><Calculator className="w-4 h-4" /> Fee preview</h3>
        <p className="text-xs text-gray-500 mb-4">Uses the <b>saved</b> rates.{unsaved && ' Save first to preview your changes.'}</p>
        <div className="space-y-3">
          <Field label="Straight-line km"><input type="number" min={0} max={2000} step={0.5} value={km} onChange={(e) => setKm(e.target.value)} className={inputCls} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Weight (kg)"><input type="number" min={0} step={0.5} value={weight} onChange={(e) => setWeight(e.target.value)} className={inputCls} /></Field>
            <Field label="Item type">
              <select value={itemType} onChange={(e) => setItemType(e.target.value)} className={inputCls}>
                {ITEM_TYPES.map((t) => <option key={t} value={t}>{t[0].toUpperCase() + t.slice(1)}</option>)}
              </select>
            </Field>
          </div>
          <button onClick={run} disabled={loading} className={`${btnSecondary} w-full`}><Calculator className="w-4 h-4" /> {loading ? 'Working…' : 'Preview'}</button>
        </div>

        {error && <div className="mt-4"><Notice tone="red">{error}</Notice></div>}
        {result && (
          <div className="mt-4 space-y-3">
            <div className="rounded-xl bg-blue-50 ring-1 ring-blue-200 p-4 text-center">
              <p className="text-xs text-blue-700 uppercase tracking-wide font-semibold">Fee</p>
              <p className="text-3xl font-bold text-gray-900 tabular-nums">{money(fee.totalFare)}</p>
              <p className="text-xs text-gray-500">{result.straightLineKm} km straight line → {result.chargedKm} km charged</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <MiniStat label="Base" value={money(fee.baseFare)} />
              <MiniStat label="Distance" value={money(fee.distanceFare)} />
              <MiniStat label="Weight" value={money(fee.weightFare)} />
              <MiniStat label="Item" value={money(fee.itemSurcharge)} />
            </div>
            {fee.minimumApplied && <p className="text-xs text-amber-700">The minimum fare applied.</p>}
          </div>
        )}
      </Card>
    </div>
  );
}
