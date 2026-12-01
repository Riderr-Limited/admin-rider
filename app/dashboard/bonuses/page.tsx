'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { Gift, Plus, Play, Pause, Zap, Trash2, XCircle, Trophy, Clock, Users as UsersIcon, Pencil } from 'lucide-react';
import { api } from '@/lib/api';
import PageHeader from '../PageHeader';
import Pagination from '../Pagination';
import {
  Badge, Card, EmptyState, LoadingBlock, Modal, Notice, Tabs, Field, ReasonModal, MiniStat,
  inputCls, selectCls, btnPrimary, btnSecondary, fmtDate, fmtDateTime, money, humanize,
} from '../ui';

type View = 'programmes' | 'rewards' | 'withdrawals';
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TYPE_META: Record<string, { label: string; icon: React.ElementType; tone: string }> = {
  challenge: { label: 'Challenge', icon: Trophy, tone: 'violet' },
  peak_pay: { label: 'Peak pay', icon: Clock, tone: 'amber' },
  referral: { label: 'Referral', icon: UsersIcon, tone: 'cyan' },
};

// <input type="datetime-local"> gives "2026-12-01T00:00" — Riderr runs on Nigeria time (UTC+1).
const toLagosIso = (v: string) => (v ? `${v}:00+01:00` : undefined);
const fromIso = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(new Date(iso).getTime() + 60 * 60 * 1000); // shift to UTC+1
  return d.toISOString().slice(0, 16);
};
const daysLabel = (days?: number[]) => (days?.length ? days.map(d => DAYS[d]).join(', ') : 'Every day');

function summary(p: any) {
  if (p.type === 'challenge') {
    return `${p.target} ${p.jobTypes?.length === 1 ? `${p.jobTypes[0]}s` : 'jobs'} ${p.period === 'campaign' ? 'during the campaign' : p.period === 'weekly' ? 'a week' : 'a day'} → ${money(p.reward)}${p.daysOfWeek?.length ? ` (${daysLabel(p.daysOfWeek)} only)` : ''}`;
  }
  if (p.type === 'peak_pay') {
    const w = (p.windows ?? []).map((x: any) => `${daysLabel(x.days)} ${x.start}–${x.end}`).join('; ');
    return `+${money(p.perJobBonus)} per job${p.dailyCapPerRider ? `, max ${p.dailyCapPerRider}/day` : ''} · ${w}`;
  }
  if (p.type === 'referral') return `${money(p.reward)} when a referred rider completes ${p.referralJobsRequired} jobs`;
  return '';
}

export default function Bonuses() {
  const [view, setView] = useState<View>('programmes');
  const [notice, setNotice] = useState<{ tone: 'green' | 'red'; text: string } | null>(null);
  const [evaluating, setEvaluating] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const flash = (tone: 'green' | 'red', text: string) => { setNotice({ tone, text }); setTimeout(() => setNotice(null), 6000); };

  const evaluate = async () => {
    setEvaluating(true);
    try {
      const res = await api.evaluateIncentives();
      const c = res.data ?? {};
      flash('green', `Bonuses checked: ${c.challenge ?? 0} challenge, ${c.peak_pay ?? 0} peak pay and ${c.referral ?? 0} referral rewards awarded`);
      setReloadKey(k => k + 1);
    } catch (e: any) { flash('red', e.message); } finally { setEvaluating(false); }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-[1600px] mx-auto">
      <PageHeader
        icon={Gift}
        title="Rider bonuses"
        subtitle="Challenges, peak pay and referral rewards for individual riders"
        gradient="from-pink-500 to-rose-600"
        action={
          <button onClick={evaluate} disabled={evaluating} className={btnSecondary} title="Bonuses are awarded every 5 minutes; this runs it now">
            <Zap className="w-4 h-4" /> {evaluating ? 'Checking…' : 'Award now'}
          </button>
        }
      />
      {notice && <div className="mb-4"><Notice tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</Notice></div>}

      <Tabs
        tabs={[{ id: 'programmes', label: 'Programmes' }, { id: 'rewards', label: 'Rewards' }, { id: 'withdrawals', label: 'Withdrawals' }]}
        value={view}
        onChange={setView}
      />

      {view === 'programmes' && <Programmes key={reloadKey} flash={flash} />}
      {view === 'rewards' && <Rewards key={reloadKey} flash={flash} />}
      {view === 'withdrawals' && <Withdrawals key={reloadKey} flash={flash} />}
    </div>
  );
}

// ── Programmes ───────────────────────────────────────────────────────────────

function Programmes({ flash }: { flash: (t: 'green' | 'red', s: string) => void }) {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [type, setType] = useState('');
  const [active, setActive] = useState('');
  const [editing, setEditing] = useState<any | 'new' | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getIncentives({ type, active });
      setItems(res.data ?? []);
    } catch (e: any) { flash('red', e.message); } finally { setLoading(false); }
  }, [type, active]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  const toggle = async (p: any) => {
    setBusyId(p._id);
    try {
      await api.updateIncentive(p._id, { active: !p.active });
      flash('green', `${p.title} ${p.active ? 'stopped' : 'restarted'}`);
      load();
    } catch (e: any) { flash('red', e.message); } finally { setBusyId(null); }
  };

  return (
    <>
      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <select value={type} onChange={e => setType(e.target.value)} className={selectCls}>
          <option value="">All types</option>
          {Object.entries(TYPE_META).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
        </select>
        <select value={active} onChange={e => setActive(e.target.value)} className={selectCls}>
          <option value="">Running & stopped</option>
          <option value="true">Running</option>
          <option value="false">Stopped</option>
        </select>
        <button onClick={() => setEditing('new')} className={`${btnPrimary} sm:ml-auto`}><Plus className="w-4 h-4" /> New programme</button>
      </div>

      <div className="mb-4">
        <Notice tone="amber">
          Watch for abuse: a rider can order their own deliveries to hit a target. If the same customer keeps appearing on one
          rider&apos;s jobs, cancel those rewards on the Rewards tab before they&apos;re withdrawn. A daily cap on peak pay limits the damage.
        </Notice>
      </div>

      {loading ? <LoadingBlock /> : items.length === 0 ? <EmptyState icon={Gift} text="No bonus programmes yet" /> : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {items.map((p) => {
            const meta = TYPE_META[p.type] ?? { label: humanize(p.type), icon: Gift, tone: 'gray' };
            const Icon = meta.icon;
            const s = p.stats ?? {};
            return (
              <Card key={p._id} className="p-4 sm:p-5 flex flex-col">
                <div className="flex items-start gap-3">
                  <div className="bg-gray-50 p-2 rounded-xl"><Icon className="w-5 h-5 text-gray-600" /></div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-semibold text-gray-900">{p.title}</p>
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                      <Badge tone={p.active ? 'green' : 'gray'}>{p.active ? 'Running' : 'Stopped'}</Badge>
                    </div>
                    <p className="text-sm text-gray-700 mt-1">{summary(p)}</p>
                    {p.description && <p className="text-xs text-gray-500 mt-0.5">{p.description}</p>}
                    <p className="text-xs text-gray-500 mt-1">
                      {fmtDate(p.startsAt)} → {p.endsAt ? fmtDate(p.endsAt) : 'no end'}
                      {p.jobTypes?.length ? ` · ${p.jobTypes.map(humanize).join(' & ')}` : ' · Deliveries & rides'}
                      {p.zone?.name ? ` · ${p.zone.name} (${p.zone.radiusKm} km)` : ''}
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 mt-3">
                  <MiniStat label="Paid out / awarded" value={money(s.totalAwarded)} />
                  <MiniStat label="Riders rewarded" value={s.ridersRewarded ?? 0} />
                </div>
                {s.rewardsByStatus && Object.keys(s.rewardsByStatus).length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {Object.entries(s.rewardsByStatus).map(([k, v]) => <Badge key={k} status={k}>{humanize(k)}: {String(v)}</Badge>)}
                  </div>
                )}
                <div className="flex justify-end gap-2 mt-3 pt-3 border-t border-gray-100">
                  <button onClick={() => setEditing(p)} className={`${btnSecondary} !py-2`}><Pencil className="w-4 h-4" /> Edit</button>
                  <button onClick={() => toggle(p)} disabled={busyId === p._id} className={`${btnSecondary} !py-2 ${p.active ? '!text-orange-700' : '!text-emerald-700'}`}>
                    {p.active ? <><Pause className="w-4 h-4" /> Stop</> : <><Play className="w-4 h-4" /> Restart</>}
                  </button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {editing && (
        <IncentiveForm
          initial={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(msg) => { setEditing(null); flash('green', msg); load(); }}
        />
      )}
    </>
  );
}

type Window = { days: number[]; start: string; end: string };

function DayPicker({ value, onChange }: { value: number[]; onChange: (v: number[]) => void }) {
  return (
    <div className="flex flex-wrap gap-1">
      {DAYS.map((d, i) => {
        const on = value.includes(i);
        return (
          <button
            type="button"
            key={d}
            onClick={() => onChange(on ? value.filter(x => x !== i) : [...value, i].sort())}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold ring-1 ${on ? 'bg-blue-600 text-white ring-blue-600' : 'bg-white text-gray-600 ring-gray-300'}`}
          >{d}</button>
        );
      })}
    </div>
  );
}

function IncentiveForm({ initial, onClose, onSaved }: { initial: any | null; onClose: () => void; onSaved: (msg: string) => void }) {
  const isEdit = !!initial;
  const [type, setType] = useState<string>(initial?.type ?? 'challenge');
  const [f, setF] = useState(() => ({
    title: initial?.title ?? '',
    description: initial?.description ?? '',
    target: String(initial?.target ?? ''),
    period: initial?.period ?? 'daily',
    reward: String(initial?.reward ?? ''),
    daysOfWeek: (initial?.daysOfWeek ?? []) as number[],
    perJobBonus: String(initial?.perJobBonus ?? ''),
    dailyCapPerRider: String(initial?.dailyCapPerRider ?? ''),
    referralJobsRequired: String(initial?.referralJobsRequired ?? '10'),
    jobDelivery: initial ? (!initial.jobTypes?.length || initial.jobTypes.includes('delivery')) : true,
    jobRide: initial ? (!initial.jobTypes?.length || initial.jobTypes.includes('ride')) : true,
    startsAt: fromIso(initial?.startsAt),
    endsAt: fromIso(initial?.endsAt),
    useZone: !!initial?.zone?.name,
    zoneName: initial?.zone?.name ?? '',
    zoneLat: String(initial?.zone?.lat ?? ''),
    zoneLng: String(initial?.zone?.lng ?? ''),
    zoneRadius: String(initial?.zone?.radiusKm ?? ''),
  }));
  const [windows, setWindows] = useState<Window[]>(initial?.windows ?? [{ days: [1, 2, 3, 4, 5], start: '17:00', end: '20:00' }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k: keyof typeof f, v: any) => setF(x => ({ ...x, [k]: v }));
  const num = (v: string) => (v === '' ? undefined : Number(v));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const jobTypes = [f.jobDelivery && 'delivery', f.jobRide && 'ride'].filter(Boolean);
    if (!jobTypes.length) { setError('Choose deliveries, rides or both'); return; }
    if (type === 'challenge' && f.period === 'campaign' && !f.endsAt) { setError('A campaign needs an end date'); return; }

    const body: Record<string, any> = {
      title: f.title.trim(),
      description: f.description.trim() || undefined,
      jobTypes,
      startsAt: toLagosIso(f.startsAt),
      endsAt: toLagosIso(f.endsAt) ?? (isEdit ? null : undefined),
      zone: f.useZone ? { name: f.zoneName, lat: num(f.zoneLat), lng: num(f.zoneLng), radiusKm: num(f.zoneRadius) } : (isEdit ? null : undefined),
    };
    if (type === 'challenge') Object.assign(body, { target: num(f.target), period: f.period, reward: num(f.reward), daysOfWeek: f.daysOfWeek.length ? f.daysOfWeek : undefined });
    if (type === 'peak_pay') Object.assign(body, { perJobBonus: num(f.perJobBonus), dailyCapPerRider: num(f.dailyCapPerRider), windows });
    if (type === 'referral') Object.assign(body, { reward: num(f.reward), referralJobsRequired: num(f.referralJobsRequired) });

    setBusy(true);
    try {
      if (isEdit) await api.updateIncentive(initial._id, body);
      else await api.createIncentive({ type, ...body });
      onSaved(isEdit ? `${body.title} updated` : `${body.title} created`);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={isEdit ? `Edit ${initial.title}` : 'New bonus programme'}
      size="lg"
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className={`${btnSecondary} flex-1`}>Cancel</button>
          <button type="submit" form="incentive-form" disabled={busy} className={`${btnPrimary} flex-1`}>{busy ? 'Saving…' : isEdit ? 'Save changes' : 'Create'}</button>
        </div>
      }
    >
      <form id="incentive-form" onSubmit={submit} className="space-y-4">
        {!isEdit && (
          <div className="grid grid-cols-3 gap-2">
            {Object.entries(TYPE_META).map(([k, m]) => {
              const Icon = m.icon;
              return (
                <button type="button" key={k} onClick={() => setType(k)}
                  className={`p-3 rounded-xl ring-2 text-left ${type === k ? 'ring-blue-600 bg-blue-50' : 'ring-gray-200 hover:ring-gray-300'}`}>
                  <Icon className="w-4 h-4 mb-1 text-gray-700" />
                  <span className="text-sm font-semibold">{m.label}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Title *"><input required value={f.title} onChange={e => set('title', e.target.value)} placeholder="e.g. Complete 5 today" className={inputCls} /></Field>
          <Field label="Description"><input value={f.description} onChange={e => set('description', e.target.value)} placeholder="Shown to riders" className={inputCls} /></Field>
        </div>

        {type === 'challenge' && (
          <>
            <div className="grid grid-cols-3 gap-4">
              <Field label="Jobs to complete *"><input required type="number" min={1} value={f.target} onChange={e => set('target', e.target.value)} className={inputCls} /></Field>
              <Field label="Period *">
                <select value={f.period} onChange={e => set('period', e.target.value)} className={inputCls}>
                  <option value="daily">Daily</option><option value="weekly">Weekly</option><option value="campaign">Campaign</option>
                </select>
              </Field>
              <Field label="Reward (₦) *"><input required type="number" min={1} value={f.reward} onChange={e => set('reward', e.target.value)} className={inputCls} /></Field>
            </div>
            <Field label="Only count jobs on these days" hint="Leave all off to count every day. Saturday + Sunday makes a weekend challenge.">
              <DayPicker value={f.daysOfWeek} onChange={v => set('daysOfWeek', v)} />
            </Field>
          </>
        )}

        {type === 'peak_pay' && (
          <>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Bonus per job (₦) *"><input required type="number" min={1} value={f.perJobBonus} onChange={e => set('perJobBonus', e.target.value)} className={inputCls} /></Field>
              <Field label="Max bonus jobs per rider per day" hint="Recommended, to limit abuse"><input type="number" min={1} value={f.dailyCapPerRider} onChange={e => set('dailyCapPerRider', e.target.value)} className={inputCls} /></Field>
            </div>
            <Field label="Peak windows (Nigeria time)" hint="A window ending before it starts runs past midnight.">
              <div className="space-y-2">
                {windows.map((w, i) => (
                  <div key={i} className="p-3 rounded-xl ring-1 ring-gray-200 space-y-2">
                    <DayPicker value={w.days} onChange={days => setWindows(ws => ws.map((x, j) => j === i ? { ...x, days } : x))} />
                    <div className="flex items-center gap-2">
                      <input type="time" value={w.start} onChange={e => setWindows(ws => ws.map((x, j) => j === i ? { ...x, start: e.target.value } : x))} className={`${inputCls} !w-auto`} />
                      <span className="text-gray-400">to</span>
                      <input type="time" value={w.end} onChange={e => setWindows(ws => ws.map((x, j) => j === i ? { ...x, end: e.target.value } : x))} className={`${inputCls} !w-auto`} />
                      {windows.length > 1 && (
                        <button type="button" onClick={() => setWindows(ws => ws.filter((_, j) => j !== i))} className="ml-auto p-2 rounded-lg hover:bg-gray-100" aria-label="Remove window"><Trash2 className="w-4 h-4 text-red-500" /></button>
                      )}
                    </div>
                  </div>
                ))}
                <button type="button" onClick={() => setWindows(ws => [...ws, { days: [6], start: '12:00', end: '22:00' }])} className={`${btnSecondary} !py-1.5`}><Plus className="w-4 h-4" /> Add window</button>
              </div>
            </Field>
          </>
        )}

        {type === 'referral' && (
          <div className="grid grid-cols-2 gap-4">
            <Field label="Reward to referrer (₦) *"><input required type="number" min={1} value={f.reward} onChange={e => set('reward', e.target.value)} className={inputCls} /></Field>
            <Field label="Jobs the new rider must complete *"><input required type="number" min={1} value={f.referralJobsRequired} onChange={e => set('referralJobsRequired', e.target.value)} className={inputCls} /></Field>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Starts" hint="Nigeria time. Blank = now"><input type="datetime-local" value={f.startsAt} onChange={e => set('startsAt', e.target.value)} className={inputCls} /></Field>
          <Field label={type === 'challenge' && f.period === 'campaign' ? 'Ends *' : 'Ends'} hint="Nigeria time. Blank = no end"><input type="datetime-local" value={f.endsAt} onChange={e => set('endsAt', e.target.value)} className={inputCls} /></Field>
        </div>

        <Field label="Counts jobs of type">
          <div className="flex gap-4 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={f.jobDelivery} onChange={e => set('jobDelivery', e.target.checked)} className="w-4 h-4 accent-blue-600" /> Deliveries</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={f.jobRide} onChange={e => set('jobRide', e.target.checked)} className="w-4 h-4 accent-blue-600" /> Rides</label>
          </div>
        </Field>

        <label className="flex items-center gap-2 text-sm font-semibold text-gray-700">
          <input type="checkbox" checked={f.useZone} onChange={e => set('useZone', e.target.checked)} className="w-4 h-4 accent-blue-600" />
          Only count jobs picked up in one area
        </label>
        {f.useZone && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Field label="Area name"><input required value={f.zoneName} onChange={e => set('zoneName', e.target.value)} placeholder="Kano central" className={inputCls} /></Field>
            <Field label="Latitude"><input required type="number" step="any" value={f.zoneLat} onChange={e => set('zoneLat', e.target.value)} className={inputCls} /></Field>
            <Field label="Longitude"><input required type="number" step="any" value={f.zoneLng} onChange={e => set('zoneLng', e.target.value)} className={inputCls} /></Field>
            <Field label="Radius (km)"><input required type="number" min={0.1} step="any" value={f.zoneRadius} onChange={e => set('zoneRadius', e.target.value)} className={inputCls} /></Field>
          </div>
        )}

        {error && <Notice tone="red">{error}</Notice>}
      </form>
    </Modal>
  );
}

// ── Rewards ──────────────────────────────────────────────────────────────────

const rewardRider = (r: any) => r.rider ?? r.driver ?? { name: r.driverId?.userId?.name ?? r.riderName, phone: r.driverId?.userId?.phone ?? r.riderPhone };

function Rewards({ flash }: { flash: (t: 'green' | 'red', s: string) => void }) {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('available');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [cancelTarget, setCancelTarget] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getRiderRewards({ status, page, limit: 20 });
      const list = res.data?.rewards ?? res.data?.items ?? res.data ?? [];
      setItems(Array.isArray(list) ? list : []);
      const pg = res.pagination ?? res.data?.pagination;
      setTotal(pg?.total ?? 0);
      setTotalPages(pg?.pages ?? 1);
    } catch (e: any) { flash('red', e.message); } finally { setLoading(false); }
  }, [status, page]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [status]);

  const cancel = async (reason: string) => {
    setBusy(true);
    try {
      await api.cancelRiderReward(cancelTarget._id, reason);
      flash('green', 'Reward cancelled');
      setCancelTarget(null);
      load();
    } catch (e: any) { flash('red', e.message); setCancelTarget(null); } finally { setBusy(false); }
  };

  return (
    <>
      <Tabs
        tabs={['available', 'withdrawing', 'paid', 'cancelled', ''].map(s => ({ id: s, label: s ? humanize(s) : 'All' }))}
        value={status}
        onChange={setStatus}
      />
      {loading ? <LoadingBlock /> : items.length === 0 ? <EmptyState icon={Trophy} text="No rewards" /> : (
        <>
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-left">
                  <tr>{['Rider', 'Programme', 'Amount', 'Status', 'Earned', ''].map(h => <th key={h} className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {items.map((r) => {
                    const rider = rewardRider(r);
                    return (
                      <tr key={r._id} className="hover:bg-gray-50">
                        <td className="px-4 py-3"><p className="font-medium text-gray-900">{rider?.name ?? '—'}</p><p className="text-xs text-gray-500">{rider?.phone ?? ''}</p></td>
                        <td className="px-4 py-3 text-gray-700">{r.incentiveId?.title ?? r.incentive?.title ?? r.title ?? humanize(r.type)}</td>
                        <td className="px-4 py-3 font-semibold tabular-nums whitespace-nowrap">{money(r.amount)}</td>
                        <td className="px-4 py-3"><Badge status={r.status} />{r.cancelReason && <p className="text-xs text-gray-500 mt-0.5">{r.cancelReason}</p>}</td>
                        <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{fmtDateTime(r.createdAt ?? r.awardedAt)}</td>
                        <td className="px-4 py-3 text-right">
                          {r.status === 'available' && (
                            <button onClick={() => setCancelTarget(r)} className={`${btnSecondary} !py-1.5 !text-red-600`}><XCircle className="w-4 h-4" /> Cancel</button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
          <Pagination page={page} totalPages={totalPages} total={total} onChange={setPage} />
        </>
      )}
      {cancelTarget && (
        <ReasonModal
          title={`Cancel ${money(cancelTarget.amount)} reward`}
          description="Only rewards not yet withdrawn can be cancelled. The rider can't withdraw it afterwards."
          placeholder="e.g. Self-ordered deliveries"
          confirmLabel="Cancel reward"
          loading={busy}
          onClose={() => setCancelTarget(null)}
          onConfirm={cancel}
        />
      )}
    </>
  );
}

// ── Withdrawals ──────────────────────────────────────────────────────────────

function Withdrawals({ flash }: { flash: (t: 'green' | 'red', s: string) => void }) {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('failed');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getRiderWithdrawals({ status, page });
      const list = res.data?.withdrawals ?? res.data?.items ?? res.data ?? [];
      setItems(Array.isArray(list) ? list : []);
      const pg = res.pagination ?? res.data?.pagination;
      setTotal(pg?.total ?? 0);
      setTotalPages(pg?.pages ?? 1);
    } catch (e: any) { flash('red', e.message); } finally { setLoading(false); }
  }, [status, page]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [status]);

  return (
    <>
      <Tabs tabs={['failed', 'processing', 'paid'].map(s => ({ id: s, label: humanize(s) }))} value={status} onChange={setStatus} />
      {status === 'failed' && (
        <div className="mb-4"><Notice tone="blue">A failed withdrawal is usually a bank account problem. Check the rider&apos;s account details with them; they can retry from the app.</Notice></div>
      )}
      {loading ? <LoadingBlock /> : items.length === 0 ? <EmptyState icon={Gift} text={`No ${status} withdrawals`} /> : (
        <>
          <div className="space-y-3">
            {items.map((w) => {
              const rider = rewardRider(w);
              return (
                <Card key={w._id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-semibold text-gray-900">{rider?.name ?? 'Rider'}</p>
                      <Badge status={w.status} />
                    </div>
                    <p className="text-xs text-gray-500">
                      {rider?.phone ?? ''}{w.bank?.bankName || w.bankName ? ` · ${w.bank?.bankName ?? w.bankName}` : ''}
                      {(w.bank?.last4 ?? w.accountLast4) ? ` •••• ${w.bank?.last4 ?? w.accountLast4}` : ''} · {fmtDateTime(w.createdAt)}
                    </p>
                    {w.error && <p className="text-sm text-red-700 mt-1">{w.error}</p>}
                  </div>
                  <div className="text-right text-sm">
                    <p className="font-bold tabular-nums">{money(w.amountSent ?? w.amount)}</p>
                    <p className="text-xs text-gray-500">{money(w.amount)} earned{w.commissionDeducted ? ` − ${money(w.commissionDeducted)} commission` : ''}</p>
                  </div>
                </Card>
              );
            })}
          </div>
          <Pagination page={page} totalPages={totalPages} total={total} onChange={setPage} />
        </>
      )}
    </>
  );
}
