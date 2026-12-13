'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle, XCircle, Ban, RotateCcw, Gauge, Package, Plus, Minus, RefreshCw, Webhook, Check, X as XIcon, Copy,
} from 'lucide-react';
import { api } from '@/lib/api';
import Pagination from './Pagination';
import {
  Badge, Modal, ReasonModal, Notice, Section, InfoGrid, MiniStat, Tabs, Field, LoadingBlock, EmptyState,
  inputCls, selectCls, btnPrimary, btnSecondary, btnDanger, btnSuccess, money, fmtDate, fmtDateTime, humanize, errorText,
} from './ui';

// Merchant status colours (rejected is grey here, unlike elsewhere in the dashboard).
export const MERCHANT_TONE: Record<string, string> = { pending_review: 'amber', active: 'green', suspended: 'red', rejected: 'gray' };
export const MERCHANT_LABEL: Record<string, string> = { pending_review: 'Pending review', active: 'Active', suspended: 'Suspended', rejected: 'Rejected' };
export const SUGGESTED_CREDIT_LIMIT = 50000;

/** Owed is at or past 80% of a set credit limit. */
export const nearLimit = (owed: number, limit: number) => limit > 0 && owed >= limit * 0.8;

export function MerchantStatus({ status }: { status?: string }) {
  return <Badge tone={MERCHANT_TONE[status ?? ''] ?? 'gray'}>{MERCHANT_LABEL[status ?? ''] ?? humanize(status)}</Badge>;
}

const ENTRY_TYPES: [string, string][] = [
  ['delivery_fee', 'Delivery fee'], ['cancellation_fee', 'Cancellation fee'], ['settlement', 'Payment received'], ['adjustment', 'Adjustment'],
];
const ENTRY_LABEL = Object.fromEntries(ENTRY_TYPES);
const ENTRY_TONE: Record<string, string> = { delivery_fee: 'blue', cancellation_fee: 'orange', settlement: 'green', adjustment: 'violet' };

const WEBHOOK_STATUSES = ['delivered', 'pending', 'sending', 'failed', 'no_endpoint'];

type Tab = 'details' | 'billing' | 'webhooks';

function Yes({ ok, yes, no }: { ok: boolean; yes: string; no: string }) {
  return (
    <span className={`inline-flex items-center gap-1 ${ok ? 'text-emerald-700' : 'text-amber-700'}`}>
      {ok ? <Check className="w-4 h-4" /> : <XIcon className="w-4 h-4" />} {ok ? yes : no}
    </span>
  );
}

function CopyText({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button onClick={() => { navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); }} className="inline-flex items-center gap-1 font-mono text-xs text-gray-700 hover:text-gray-900">
      {text} {done ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3 text-gray-400" />}
    </button>
  );
}

export default function MerchantDetail({
  partnerId, onClose, onChanged, onOpenDeliveries,
}: {
  partnerId: string;
  onClose: () => void;
  onChanged?: () => void;
  onOpenDeliveries?: (partner: { id: string; name: string }) => void;
}) {
  const [m, setM] = useState<any | null>(null);
  const [tab, setTab] = useState<Tab>('details');
  const [notice, setNotice] = useState<{ tone: 'green' | 'red'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<null | 'approve' | 'reject' | 'suspend' | 'activate' | 'credit'>(null);

  const flash = (tone: 'green' | 'red', text: string) => { setNotice({ tone, text }); setTimeout(() => setNotice(null), tone === 'red' ? 9000 : 5000); };

  const load = useCallback(async () => {
    try {
      const res = await api.getPartnerById(partnerId);
      setM(res.data);
    } catch (e) {
      flash('red', errorText(e));
    }
  }, [partnerId]);

  useEffect(() => { load(); }, [load]);

  const act = async (fn: () => Promise<any>, fallback: string) => {
    setBusy(true);
    try {
      const res = await fn();
      flash('green', res.message ?? fallback);
      setDialog(null);
      await load();
      onChanged?.();
    } catch (e) {
      flash('red', errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const id = m?.id ?? partnerId;
  const status = m?.status;
  const billing = m?.billing ?? {};
  const creditLimit = Number(billing.creditLimit ?? m?.creditLimit ?? 0);
  const owed = Number(billing.owed ?? m?.owed ?? 0);

  return (
    <Modal
      title={m?.businessName ?? 'Merchant'}
      subtitle={m && <span className="flex flex-wrap items-center gap-1.5 mt-1"><MerchantStatus status={status} />{m.liveEnabled && <Badge tone="green">Live mode open</Badge>}<span className="text-xs text-gray-500">Signed up {fmtDate(m.createdAt)}</span></span>}
      onClose={onClose}
      size="xl"
      footer={m && (
        <div className="flex flex-wrap gap-2">
          {status === 'pending_review' && (
            <>
              <button onClick={() => setDialog('approve')} className={btnSuccess}><CheckCircle className="w-4 h-4" /> Approve</button>
              <button onClick={() => setDialog('reject')} className={btnDanger}><XCircle className="w-4 h-4" /> Reject</button>
            </>
          )}
          {status === 'active' && <button onClick={() => setDialog('suspend')} className={btnDanger}><Ban className="w-4 h-4" /> Suspend</button>}
          {(status === 'suspended' || status === 'rejected') && (
            <button onClick={() => setDialog('activate')} className={btnSuccess}><RotateCcw className="w-4 h-4" /> Reactivate</button>
          )}
          <button onClick={() => setDialog('credit')} className={btnSecondary}><Gauge className="w-4 h-4" /> Set credit limit</button>
          {onOpenDeliveries && (
            <button onClick={() => onOpenDeliveries({ id, name: m.businessName })} className={`${btnSecondary} sm:ml-auto`}><Package className="w-4 h-4" /> View deliveries</button>
          )}
        </div>
      )}
    >
      {notice && <div className="mb-4"><Notice tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</Notice></div>}

      {!m ? <LoadingBlock /> : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 mb-4">
            <MiniStat label="Owes Riderr" value={<span className={owed > 0 ? (nearLimit(owed, creditLimit) ? 'text-red-700' : 'text-gray-900') : 'text-gray-900'}>{money(owed)}</span>} />
            <MiniStat label="Credit limit" value={creditLimit > 0 ? money(creditLimit) : 'No limit'} />
            <MiniStat label="Credit left" value={billing.creditAvailable == null ? '—' : money(billing.creditAvailable)} />
            <MiniStat label="In progress" value={`${billing.inProgress?.orders ?? 0} · ${money(billing.inProgress?.fees ?? 0)}`} />
          </div>

          <Tabs tabs={[{ id: 'details', label: 'Details' }, { id: 'billing', label: 'Billing' }, { id: 'webhooks', label: 'Webhook log' }]} value={tab} onChange={setTab} />

          {tab === 'details' && <DetailsTab m={m} />}
          {tab === 'billing' && <BillingTab partnerId={id} onBilling={(b) => setM((prev: any) => ({ ...prev, billing: { ...prev?.billing, ...b } }))} onChanged={onChanged} />}
          {tab === 'webhooks' && <WebhooksTab partnerId={id} />}
        </>
      )}

      {dialog === 'approve' && m && (
        <ApproveDialog
          m={m}
          loading={busy}
          onClose={() => setDialog(null)}
          onConfirm={(body) => act(() => api.approvePartner(id, body), 'Merchant approved: live mode is open')}
        />
      )}
      {dialog === 'reject' && (
        <ReasonModal
          title={`Reject ${m?.businessName}?`}
          description="Their API stops working in both test and live mode. The merchant sees this reason."
          placeholder="e.g. We couldn't verify the business address. Please update it and contact support."
          confirmLabel="Reject merchant"
          loading={busy}
          onClose={() => setDialog(null)}
          onConfirm={(reason) => act(() => api.rejectPartner(id, reason), 'Merchant rejected')}
        />
      )}
      {dialog === 'suspend' && (
        <ReasonModal
          title={`Suspend ${m?.businessName}?`}
          description={<><b>Their API keys stop working now</b>, in both test and live mode. Deliveries they already sent carry on.</>}
          placeholder="e.g. Unpaid balance"
          confirmLabel="Suspend now"
          loading={busy}
          onClose={() => setDialog(null)}
          onConfirm={(reason) => act(() => api.suspendPartner(id, reason), 'Merchant suspended')}
        />
      )}
      {dialog === 'activate' && (
        <ReasonModal
          title={`Reactivate ${m?.businessName}?`}
          description={`This undoes the ${status === 'rejected' ? 'rejection' : 'suspension'}; their API keys work again.`}
          label="Note"
          required={false}
          confirmLabel="Reactivate"
          tone="success"
          loading={busy}
          onClose={() => setDialog(null)}
          onConfirm={(note) => act(() => api.activatePartner(id, note || undefined), 'Merchant active')}
        />
      )}
      {dialog === 'credit' && (
        <CreditLimitDialog
          current={creditLimit}
          owed={owed}
          loading={busy}
          onClose={() => setDialog(null)}
          onConfirm={(limit) => act(() => api.setPartnerCreditLimit(id, limit), limit > 0 ? `Credit limit set to ${money(limit)}` : 'Credit limit removed')}
        />
      )}
    </Modal>
  );
}

function DetailsTab({ m }: { m: any }) {
  const owner = m.owner ?? {};
  const testUsed = !!m.keys?.test?.lastUsedAt;
  const key = (k: any) => k ? <span className="font-mono text-xs">{k.prefix}…{k.last4}{k.lastUsedAt ? <span className="text-gray-500 font-sans"> · used {fmtDateTime(k.lastUsedAt)}</span> : <span className="text-gray-500 font-sans"> · never used</span>}</span> : <span className="text-gray-400">None</span>;
  const hook = (h: any) => h?.url ? <span className="break-all text-xs"><span className="font-mono">{h.url}</span>{!h.hasSecret && <span className="text-amber-700"> · no signing secret</span>}</span> : <span className="text-gray-400">Not set</span>;

  return (
    <div>
      {m.status === 'pending_review' && (
        <div className="rounded-xl ring-1 ring-amber-200 bg-amber-50/50 p-4 mb-4">
          <p className="font-semibold text-gray-900 mb-2">Before approving</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
            <div><span className="text-gray-500">Business address: </span>{m.businessAddress || <span className="text-amber-700">Not given</span>}</div>
            <div><span className="text-gray-500">CAC number: </span>{m.cacNumber || <span className="text-amber-700">Not given</span>}</div>
            <div><span className="text-gray-500">Website: </span>{m.website ? <a href={m.website} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline break-all">{m.website}</a> : <span className="text-amber-700">Not given</span>}</div>
            <div><span className="text-gray-500">Owner email: </span><Yes ok={!!owner.emailVerified} yes="Verified" no="Not verified" /></div>
            <div className="sm:col-span-2"><span className="text-gray-500">Test mode: </span><Yes ok={testUsed} yes={`Used (last ${fmtDateTime(m.keys.test.lastUsedAt)})`} no="Not tried yet" /></div>
          </div>
        </div>
      )}

      {m.status === 'suspended' && m.suspendedReason && <div className="mb-4"><Notice tone="red">Suspended: {m.suspendedReason}</Notice></div>}
      {m.reviewNote && <div className="mb-4"><Notice tone="blue">Review note{m.reviewedAt ? ` (${fmtDateTime(m.reviewedAt)})` : ''}: {m.reviewNote}</Notice></div>}

      <Section title="Business">
        <InfoGrid items={[
          ['Business name', m.businessName],
          ['Contact', m.contactName || '—'],
          ['Contact email', m.contactEmail ? <a href={`mailto:${m.contactEmail}`} className="text-blue-600 hover:underline">{m.contactEmail}</a> : '—'],
          ['Contact phone', m.contactPhone || '—'],
          ['Website', m.website ? <a href={m.website} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline break-all">{m.website}</a> : '—'],
          ['CAC number', m.cacNumber || '—'],
          ['Business address', m.businessAddress || '—'],
          ['Merchant ID', <CopyText key="id" text={String(m.id)} />],
        ]} />
      </Section>

      <Section title="Portal login">
        <InfoGrid items={[
          ['Name', owner.name || '—'],
          ['Email', owner.email ? <span>{owner.email} <Badge tone={owner.emailVerified ? 'green' : 'amber'}>{owner.emailVerified ? 'Verified' : 'Not verified'}</Badge></span> : '—'],
          ['Phone', owner.phone || '—'],
          ['Last login', fmtDateTime(owner.lastLoginAt)],
        ]} />
      </Section>

      <Section title="API">
        <InfoGrid items={[
          ['Requests', Number(m.requestCount ?? 0).toLocaleString()],
          ['Last request', fmtDateTime(m.lastUsedAt)],
          ['Test key', key(m.keys?.test)],
          ['Live key', key(m.keys?.live)],
          ['Test webhook', hook(m.webhooks?.test)],
          ['Live webhook', hook(m.webhooks?.live)],
        ]} />
      </Section>

      <Section title={`Pickup locations (${m.pickupLocations?.length ?? 0})`}>
        {!m.pickupLocations?.length ? <p className="text-sm text-gray-500">None yet.</p> : (
          <div className="space-y-2">
            {m.pickupLocations.map((l: any) => (
              <div key={l.id} className="rounded-xl bg-gray-50 px-3 py-2.5 text-sm">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold">{l.name}</span>
                  {l.isDefault && <Badge tone="blue">Default</Badge>}
                </div>
                <p className="text-gray-600">{l.address}</p>
                {(l.contactName || l.contactPhone) && <p className="text-xs text-gray-500">{[l.contactName, l.contactPhone].filter(Boolean).join(' · ')}</p>}
                {l.instructions && <p className="text-xs text-gray-500">{l.instructions}</p>}
              </div>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}

function ApproveDialog({ m, loading, onClose, onConfirm }: { m: any; loading: boolean; onClose: () => void; onConfirm: (body: { note?: string; creditLimit?: number }) => void }) {
  const [limit, setLimit] = useState(String(m.creditLimit > 0 ? m.creditLimit : SUGGESTED_CREDIT_LIMIT));
  const [note, setNote] = useState('');
  const n = Number(limit);
  const valid = limit.trim() !== '' && Number.isFinite(n) && n >= 0;
  return (
    <Modal
      title={`Approve ${m.businessName}?`}
      size="sm"
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <button onClick={onClose} className={`${btnSecondary} flex-1`}>Cancel</button>
          <button onClick={() => onConfirm({ creditLimit: n, ...(note.trim() ? { note: note.trim() } : {}) })} disabled={loading || !valid} className={`${btnSuccess} flex-1`}>
            {loading ? 'Working…' : 'Approve'}
          </button>
        </div>
      }
    >
      <div className="space-y-4 text-sm">
        <p className="text-gray-600">This opens live mode: they can create live keys and send real deliveries. The merchant is notified and emailed.</p>
        <Field label="Credit limit (₦)" hint={n === 0 ? 'No limit: they can run up any balance. Not recommended for a new merchant.' : 'Once what they owe plus orders in progress reaches this, new orders are refused until they pay.'}>
          <input type="number" min={0} step={1000} value={limit} onChange={(e) => setLimit(e.target.value)} className={inputCls} />
        </Field>
        <Field label="Note (optional)">
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className={`${inputCls} resize-none`} />
        </Field>
      </div>
    </Modal>
  );
}

function CreditLimitDialog({ current, owed, loading, onClose, onConfirm }: { current: number; owed: number; loading: boolean; onClose: () => void; onConfirm: (limit: number) => void }) {
  const [limit, setLimit] = useState(String(current || ''));
  const n = Number(limit);
  const valid = limit.trim() !== '' && Number.isFinite(n) && n >= 0;
  return (
    <Modal
      title="Set credit limit"
      size="sm"
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <button onClick={onClose} className={`${btnSecondary} flex-1`}>Cancel</button>
          <button onClick={() => onConfirm(n)} disabled={loading || !valid} className={`${btnPrimary} flex-1`}>{loading ? 'Saving…' : 'Save'}</button>
        </div>
      }
    >
      <div className="space-y-4 text-sm">
        <p className="text-gray-600">
          Once what the merchant owes plus the fees of deliveries in progress reaches the limit, new orders are refused
          (<span className="font-mono text-xs">402 CREDIT_LIMIT_REACHED</span>) until they pay. They owe {money(owed)} now.
        </p>
        <Field label="Credit limit (₦)" hint="0 means no limit.">
          <input type="number" min={0} step={1000} value={limit} onChange={(e) => setLimit(e.target.value)} className={inputCls} autoFocus />
        </Field>
        {valid && n > 0 && n <= owed && <Notice tone="amber">That&apos;s at or below what they owe now, so their new orders will be refused straight away.</Notice>}
      </div>
    </Modal>
  );
}

function BillingTab({ partnerId, onBilling, onChanged }: { partnerId: string; onBilling: (b: any) => void; onChanged?: () => void }) {
  const [entries, setEntries] = useState<any[]>([]);
  const [billing, setBilling] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [type, setType] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [dialog, setDialog] = useState<null | 'settlement' | 'adjustment'>(null);
  const [notice, setNotice] = useState<{ tone: 'green' | 'red'; text: string } | null>(null);

  const fetchLedger = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getPartnerLedger(partnerId, { type, from, to, page });
      setEntries(res.data?.entries ?? []);
      setBilling(res.data?.billing ?? null);
      setPages(res.pagination?.pages ?? 1);
      setTotal(res.pagination?.total ?? 0);
    } catch (e) {
      setNotice({ tone: 'red', text: errorText(e) });
    } finally {
      setLoading(false);
    }
  }, [partnerId, type, from, to, page]);

  useEffect(() => { fetchLedger(); }, [fetchLedger]);
  useEffect(() => { setPage(1); }, [type, from, to]);

  const saved = (res: any, text: string) => {
    if (res.data?.billing) { setBilling(res.data.billing); onBilling(res.data.billing); }
    setNotice({ tone: 'green', text });
    setDialog(null);
    fetchLedger();
    onChanged?.();
  };

  const t = billing?.totals ?? {};

  return (
    <div>
      {notice && <div className="mb-4"><Notice tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</Notice></div>}

      {billing && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 mb-4">
          <MiniStat label={`Delivery fees (${t.deliveriesCharged ?? 0})`} value={money(t.deliveryFees)} />
          <MiniStat label="Cancellation fees" value={money(t.cancellationFees)} />
          <MiniStat label="Paid to Riderr" value={money(t.settled)} />
          <MiniStat label="Adjustments" value={money(t.adjustments)} />
        </div>
      )}

      <div className="flex flex-wrap items-end gap-2 mb-4">
        <select value={type} onChange={(e) => setType(e.target.value)} className={selectCls}>
          <option value="">All entries</option>
          {ENTRY_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <label className="flex items-center gap-2 text-xs text-gray-500">From <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={selectCls} /></label>
        <label className="flex items-center gap-2 text-xs text-gray-500">To <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={selectCls} /></label>
        <div className="flex gap-2 sm:ml-auto">
          <button onClick={() => setDialog('adjustment')} className={btnSecondary}><Plus className="w-4 h-4" /><Minus className="w-4 h-4 -ml-1.5" /> Add adjustment</button>
          <button onClick={() => setDialog('settlement')} className={btnSuccess}><Plus className="w-4 h-4" /> Record payment</button>
        </div>
      </div>

      {loading ? <LoadingBlock /> : entries.length === 0 ? <EmptyState icon={Gauge} text="No entries" /> : (
        <>
          <div className="overflow-x-auto rounded-xl ring-1 ring-gray-200">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-xs text-gray-500 uppercase tracking-wide">
                <tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">Type</th><th className="px-3 py-2">Details</th><th className="px-3 py-2 text-right">Amount</th></tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {entries.map((e) => (
                  <tr key={e.id} className="align-top">
                    <td className="px-3 py-2.5 whitespace-nowrap text-gray-600">{fmtDateTime(e.createdAt)}</td>
                    <td className="px-3 py-2.5"><Badge tone={ENTRY_TONE[e.type] ?? 'gray'}>{ENTRY_LABEL[e.type] ?? humanize(e.type)}</Badge></td>
                    <td className="px-3 py-2.5 min-w-[220px]">
                      <p className="text-gray-900">{e.description || '—'}</p>
                      <p className="text-xs text-gray-500">
                        {[
                          e.merchantOrderRef && `Order ${e.merchantOrderRef}`,
                          e.referenceId && `Delivery ${e.referenceId}`,
                          e.paymentReference && `Payment ref ${e.paymentReference}`,
                          e.paidAt && `Paid ${fmtDate(e.paidAt)}`,
                        ].filter(Boolean).join(' · ')}
                      </p>
                      {e.note && <p className="text-xs text-gray-600 italic">{e.note}</p>}
                    </td>
                    <td className={`px-3 py-2.5 text-right font-semibold tabular-nums whitespace-nowrap ${Number(e.amount) < 0 ? 'text-emerald-700' : 'text-gray-900'}`}>
                      {Number(e.amount) < 0 ? `−${money(Math.abs(e.amount))}` : `+${money(e.amount)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-gray-500 mt-2">+ adds to what the merchant owes; − reduces it.</p>
          <Pagination page={page} totalPages={pages} total={total} onChange={setPage} />
        </>
      )}

      {dialog === 'settlement' && (
        <SettlementDialog
          owed={Number(billing?.owed ?? 0)}
          onClose={() => setDialog(null)}
          onSave={async (body) => saved(await api.addPartnerSettlement(partnerId, body), `Payment of ${money(body.amount)} recorded. The merchant has been notified.`)}
        />
      )}
      {dialog === 'adjustment' && (
        <AdjustmentDialog
          onClose={() => setDialog(null)}
          onSave={async (body) => saved(await api.addPartnerAdjustment(partnerId, body), `Adjustment of ${body.amount < 0 ? '−' : '+'}${money(Math.abs(body.amount))} added`)}
        />
      )}
    </div>
  );
}

function useSubmit<T>(onSave: (body: T) => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (body: T) => {
    setBusy(true);
    setError(null);
    try { await onSave(body); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  return { busy, error, submit };
}

function SettlementDialog({ owed, onClose, onSave }: { owed: number; onClose: () => void; onSave: (body: { amount: number; paymentReference?: string; paidAt?: string; note?: string }) => Promise<void> }) {
  const [amount, setAmount] = useState(owed > 0 ? String(owed) : '');
  const [ref, setRef] = useState('');
  const [paidAt, setPaidAt] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  const { busy, error, submit } = useSubmit(onSave);
  const n = Number(amount);
  const valid = Number.isFinite(n) && n > 0;
  return (
    <Modal
      title="Record payment from merchant"
      size="sm"
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <button onClick={onClose} className={`${btnSecondary} flex-1`}>Cancel</button>
          <button
            onClick={() => submit({ amount: n, ...(ref.trim() ? { paymentReference: ref.trim() } : {}), ...(paidAt ? { paidAt } : {}), ...(note.trim() ? { note: note.trim() } : {}) })}
            disabled={busy || !valid}
            className={`${btnSuccess} flex-1`}
          >
            {busy ? 'Saving…' : 'Record payment'}
          </button>
        </div>
      }
    >
      <div className="space-y-4 text-sm">
        {error && <Notice tone="red">{error}</Notice>}
        <p className="text-gray-600">Record money the merchant has already paid Riderr. They owe {money(owed)} now and will be notified.</p>
        <Field label="Amount (₦) *"><input type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} className={inputCls} autoFocus /></Field>
        {valid && n > owed && <Notice tone="amber">That&apos;s more than they owe; the extra stays as credit on their balance.</Notice>}
        <Field label="Payment reference"><input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="e.g. TRF-123" className={inputCls} /></Field>
        <Field label="Paid on"><input type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} className={inputCls} /></Field>
        <Field label="Note"><textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className={`${inputCls} resize-none`} /></Field>
      </div>
    </Modal>
  );
}

function AdjustmentDialog({ onClose, onSave }: { onClose: () => void; onSave: (body: { amount: number; note: string; deliveryId?: string }) => Promise<void> }) {
  const [direction, setDirection] = useState<'reduce' | 'add'>('reduce');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [deliveryId, setDeliveryId] = useState('');
  const { busy, error, submit } = useSubmit(onSave);
  const n = Number(amount);
  const valid = Number.isFinite(n) && n > 0 && note.trim().length > 0;
  return (
    <Modal
      title="Add adjustment"
      size="sm"
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <button onClick={onClose} className={`${btnSecondary} flex-1`}>Cancel</button>
          <button
            onClick={() => submit({ amount: direction === 'reduce' ? -n : n, note: note.trim(), ...(deliveryId.trim() ? { deliveryId: deliveryId.trim() } : {}) })}
            disabled={busy || !valid}
            className={`${btnPrimary} flex-1`}
          >
            {busy ? 'Saving…' : 'Add adjustment'}
          </button>
        </div>
      }
    >
      <div className="space-y-4 text-sm">
        {error && <Notice tone="red">{error}</Notice>}
        <div className="grid grid-cols-2 gap-2">
          {([['reduce', 'Reduce what they owe', 'e.g. waive a fee'], ['add', 'Add to what they owe', 'e.g. agreed charge for a failed delivery']] as const).map(([v, l, h]) => (
            <button key={v} onClick={() => setDirection(v)} className={`text-left rounded-xl p-3 ring-1 ${direction === v ? 'ring-2 ring-blue-500 bg-blue-50/50' : 'ring-gray-200'}`}>
              <p className="font-semibold text-gray-900">{l}</p>
              <p className="text-xs text-gray-500">{h}</p>
            </button>
          ))}
        </div>
        <Field label="Amount (₦) *"><input type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} className={inputCls} autoFocus /></Field>
        <Field label="Note *" hint="Required. Say why, e.g. which delivery and what was agreed.">
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className={`${inputCls} resize-none`} />
        </Field>
        <Field label="Delivery ID (optional)" hint="The delivery's database ID, if it's about one delivery.">
          <input value={deliveryId} onChange={(e) => setDeliveryId(e.target.value)} className={`${inputCls} font-mono`} />
        </Field>
      </div>
    </Modal>
  );
}

function WebhooksTab({ partnerId }: { partnerId: string }) {
  const [mode, setMode] = useState<'live' | 'test'>('live');
  const [status, setStatus] = useState('');
  const [events, setEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getPartnerWebhookEvents(partnerId, { mode, status, page });
      setEvents(res.data ?? []);
      setPages(res.pagination?.pages ?? 1);
      setTotal(res.pagination?.total ?? 0);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [partnerId, mode, status, page]);

  useEffect(() => { fetchEvents(); }, [fetchEvents]);
  useEffect(() => { setPage(1); }, [mode, status]);

  return (
    <div>
      <p className="text-sm text-gray-500 mb-3">Use this when a merchant says they aren&apos;t getting updates. &ldquo;Their server said&rdquo; shows what their webhook URL answered.</p>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="inline-flex p-1 bg-gray-200/70 rounded-xl">
          {(['live', 'test'] as const).map((v) => (
            <button key={v} onClick={() => setMode(v)} className={`px-3 py-1.5 rounded-lg text-sm font-semibold ${mode === v ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600'}`}>{v === 'live' ? 'Live' : 'Test'}</button>
          ))}
        </div>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className={selectCls}>
          <option value="">All statuses</option>
          {WEBHOOK_STATUSES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
        </select>
        <button onClick={fetchEvents} className={`${btnSecondary} !py-2 sm:ml-auto`}><RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Refresh</button>
      </div>

      {error && <div className="mb-4"><Notice tone="red">{error}</Notice></div>}

      {loading ? <LoadingBlock /> : events.length === 0 ? <EmptyState icon={Webhook} text={`No ${mode} webhook events`} /> : (
        <>
          <div className="space-y-2">
            {events.map((e) => (
              <div key={e.id} className="rounded-xl ring-1 ring-gray-200 px-3 py-2.5 text-sm">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-semibold text-gray-900">{e.type}</span>
                  <Badge status={e.status}>{e.status === 'no_endpoint' ? 'No webhook URL' : humanize(e.status)}</Badge>
                  <span className="text-xs text-gray-500">{fmtDateTime(e.createdAt)}</span>
                  {e.attempts > 0 && <span className="text-xs text-gray-500">· {e.attempts} attempt{e.attempts === 1 ? '' : 's'}</span>}
                </div>
                <div className="text-xs text-gray-600 mt-1 space-y-0.5">
                  {e.lastResponseStatus != null && (
                    <p>Their server said: <span className={`font-mono font-semibold ${e.lastResponseStatus >= 200 && e.lastResponseStatus < 300 ? 'text-emerald-700' : 'text-red-700'}`}>HTTP {e.lastResponseStatus}</span>{e.lastAttemptAt && ` at ${fmtDateTime(e.lastAttemptAt)}`}</p>
                  )}
                  {e.lastError && <p className="text-red-700">Error: {e.lastError}</p>}
                  {e.deliveredAt && <p className="text-emerald-700">Delivered {fmtDateTime(e.deliveredAt)}</p>}
                  {e.nextAttemptAt && <p>Next try {fmtDateTime(e.nextAttemptAt)}</p>}
                  <p className="text-gray-400 font-mono">{e.id}{e.deliveryId && ` · delivery ${e.deliveryId.slice(-8)}`}</p>
                </div>
              </div>
            ))}
          </div>
          <Pagination page={page} totalPages={pages} total={total} onChange={setPage} />
        </>
      )}
    </div>
  );
}
