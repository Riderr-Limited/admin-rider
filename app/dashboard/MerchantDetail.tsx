'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle, XCircle, Ban, RotateCcw, Lock, Gauge, Package, Plus, Minus, RefreshCw, Webhook, Check, X as XIcon, Copy, FileText, CreditCard,
} from 'lucide-react';
import { api, type MerchantBillingBody } from '@/lib/api';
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

type Tab = 'details' | 'billing' | 'invoices' | 'payments' | 'webhooks';

/** Prepaid or postpaid (with period). */
export function BillingMode({ m }: { m: any }) {
  const mode = m?.billingMode ?? m?.billing?.mode ?? 'prepaid';
  const lock = m?.billingLocked ? <Lock className="w-3 h-3" aria-label="Locked by Riderr" /> : null;
  if (mode === 'postpaid') return <Badge tone="violet">{lock}Postpaid{m?.billingPeriod ? ` · ${m.billingPeriod}` : ''}</Badge>;
  return <Badge tone="blue">{lock}Prepaid</Badge>;
}

/** owed < 0 is prepaid money held in the merchant's wallet. */
export function owedText(owed: number) {
  return owed < 0 ? `${money(Math.abs(owed))} in wallet` : money(owed);
}

/** Billing periods run in Lagos time. */
export const lagosDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-NG', { timeZone: 'Africa/Lagos', year: 'numeric', month: 'short', day: 'numeric' }) : '—';
/** periodEnd is exclusive: the last day is periodEnd minus 1 ms. */
export const periodText = (inv: any) =>
  inv?.periodStart && inv?.periodEnd ? `${lagosDate(inv.periodStart)} – ${lagosDate(new Date(new Date(inv.periodEnd).getTime() - 1).toISOString())}` : '—';

export const INVOICE_TONE: Record<string, string> = { open: 'blue', overdue: 'red', paid: 'green' };
const PAYMENT_TONE: Record<string, string> = { pending: 'amber', successful: 'green', failed: 'red', expired: 'gray' };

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
  const [dialog, setDialog] = useState<null | 'approve' | 'reject' | 'suspend' | 'activate' | 'billing'>(null);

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
  const owed = Number(billing.owed ?? m?.owed ?? 0);
  const postpaid = (m?.billingMode ?? billing.mode) === 'postpaid';

  return (
    <Modal
      title={m?.businessName ?? 'Merchant'}
      subtitle={m && <span className="flex flex-wrap items-center gap-1.5 mt-1"><MerchantStatus status={status} />{m.liveEnabled && <Badge tone="green">Live mode open</Badge>}<BillingMode m={m} /><span className="text-xs text-gray-500">Signed up {fmtDate(m.createdAt)}</span></span>}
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
          <button onClick={() => setDialog('billing')} className={btnSecondary}><Gauge className="w-4 h-4" /> Billing settings</button>
          {onOpenDeliveries && (
            <button onClick={() => onOpenDeliveries({ id, name: m.businessName })} className={`${btnSecondary} sm:ml-auto`}><Package className="w-4 h-4" /> View deliveries</button>
          )}
        </div>
      )}
    >
      {notice && <div className="mb-4"><Notice tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</Notice></div>}

      {!m ? <LoadingBlock /> : (
        <>
          <BillingCard m={m} billing={billing} onEdit={() => setDialog('billing')} />

          <Tabs tabs={[{ id: 'details', label: 'Details' }, { id: 'billing', label: 'Statement' }, { id: 'invoices', label: 'Invoices' }, { id: 'payments', label: 'Online payments' }, { id: 'webhooks', label: 'Webhook log' }]} value={tab} onChange={setTab} />

          {tab === 'details' && <DetailsTab m={m} />}
          {tab === 'invoices' && <InvoicesTab partnerId={id} postpaid={postpaid} onChanged={() => { load(); onChanged?.(); }} />}
          {tab === 'payments' && <PaymentsTab partnerId={id} />}
          {tab === 'billing' && <BillingTab partnerId={id} onBilling={() => load()} onChanged={onChanged} />}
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
      {dialog === 'billing' && (
        <BillingSettingsDialog
          m={m}
          owed={owed}
          loading={busy}
          onClose={() => setDialog(null)}
          onConfirm={(body) => act(() => api.setPartnerBilling(id, body), 'Billing settings saved')}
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
            <div><span className="text-gray-500">Test mode: </span><Yes ok={testUsed} yes={`Used (last ${fmtDateTime(m.keys.test.lastUsedAt)})`} no="Not tried yet" /></div>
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

      <Section title="Their commission">
        <p className="text-sm text-gray-700">
          {!m.commission || m.commission.type === 'none' || !m.commission.value
            ? 'None: shoppers pay only Riderr\u2019s fee.'
            : m.commission.type === 'percent'
              ? `${m.commission.value}% added on top of Riderr's fee.`
              : `${money(m.commission.value)} added on top of Riderr's fee.`}
        </p>
        <p className="text-xs text-gray-500 mt-1">The merchant sets this and keeps it. Riderr charges only its own fee.</p>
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

type BillingForm = { mode: 'prepaid' | 'postpaid'; period: 'weekly' | 'monthly'; terms: string; limit: string; locked: boolean };

const formFrom = (m: any, suggestLimit: boolean): BillingForm => ({
  mode: m?.billingMode === 'postpaid' ? 'postpaid' : 'prepaid',
  period: m?.billingPeriod === 'weekly' ? 'weekly' : 'monthly',
  terms: String(m?.paymentTermsDays ?? 7),
  limit: String(Number(m?.creditLimit) > 0 ? m.creditLimit : suggestLimit ? SUGGESTED_CREDIT_LIMIT : 0),
  locked: !!m?.billingLocked,
});

const formValid = (f: BillingForm) => {
  if (f.mode === 'prepaid') return true;
  const t = Number(f.terms), l = Number(f.limit);
  return f.terms.trim() !== '' && Number.isInteger(t) && t >= 0 && t <= 90 && f.limit.trim() !== '' && Number.isFinite(l) && l >= 0;
};

const formBody = (f: BillingForm): MerchantBillingBody =>
  f.mode === 'prepaid'
    ? { billingMode: 'prepaid', billingLocked: f.locked }
    : { billingMode: 'postpaid', billingPeriod: f.period, paymentTermsDays: Number(f.terms), creditLimit: Number(f.limit), billingLocked: f.locked };

const modeText = (m: any) =>
  m?.billingMode === 'postpaid' ? `Postpaid, ${m.billingPeriod === 'weekly' ? 'weekly' : 'monthly'} invoices` : 'Prepaid';

function LockSwitch({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-start gap-3 rounded-xl ring-1 ring-gray-200 p-3 cursor-pointer">
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 w-4 h-4" />
      <span>
        <span className="block font-semibold text-gray-900 inline-flex items-center gap-1.5"><Lock className="w-3.5 h-3.5" /> Only Riderr can change this</span>
        <span className="block text-xs text-gray-500">The merchant can no longer switch its own billing mode or period in the portal.</span>
      </span>
    </label>
  );
}

function BillingFields({ f, set, wasPostpaid, owed }: { f: BillingForm; set: (f: BillingForm) => void; wasPostpaid: boolean; owed: number }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        {([['prepaid', 'Prepaid', 'Tops up a wallet first; each delivery is paid from it'], ['postpaid', 'Postpaid', 'Invoiced each week or month; pays afterwards']] as const).map(([v, l, h]) => (
          <button key={v} type="button" onClick={() => set({ ...f, mode: v })} className={`text-left rounded-xl p-3 ring-1 ${f.mode === v ? 'ring-2 ring-blue-500 bg-blue-50/50' : 'ring-gray-200'}`}>
            <p className="font-semibold text-gray-900">{l}</p>
            <p className="text-xs text-gray-500">{h}</p>
          </button>
        ))}
      </div>
      {f.mode === 'prepaid' ? (
        <p className="text-xs text-gray-500">When their wallet is too low, new live orders are refused (<span className="font-mono">INSUFFICIENT_BALANCE</span>) until they top up in the developer portal.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Invoice period">
              <select value={f.period} onChange={(e) => set({ ...f, period: e.target.value as BillingForm['period'] })} className={inputCls}>
                <option value="weekly">Weekly (Mon–Sun)</option>
                <option value="monthly">Monthly</option>
              </select>
            </Field>
            <Field label="Payment terms (days)" hint="0–90 days after the invoice">
              <input type="number" min={0} max={90} value={f.terms} onChange={(e) => set({ ...f, terms: e.target.value })} className={inputCls} />
            </Field>
          </div>
          <Field label="Credit limit (₦)" hint={Number(f.limit) === 0 ? 'No limit: not recommended for a new postpaid merchant.' : 'Once what they owe plus orders in progress reaches this, new orders are refused.'}>
            <input type="number" min={0} step={1000} value={f.limit} onChange={(e) => set({ ...f, limit: e.target.value })} className={inputCls} />
          </Field>
          <p className="text-xs text-gray-500">While any invoice is overdue, new live orders are refused (<span className="font-mono">INVOICE_OVERDUE</span>).</p>
          {!wasPostpaid && <Notice tone="blue">Invoicing starts from now. Earlier charges are never invoiced.</Notice>}
        </>
      )}
      {wasPostpaid && f.mode === 'prepaid' && (
        <Notice tone="amber">
          Switching to prepaid: use &ldquo;Invoice now&rdquo; on the Invoices tab first so their last charges are invoiced.
          {owed > 0 && <> They owe {money(owed)}: it comes off their wallet, so they must top up past it before sending live orders.</>}
        </Notice>
      )}
      <LockSwitch value={f.locked} onChange={(locked) => set({ ...f, locked })} />
    </div>
  );
}

function ApproveDialog({ m, loading, onClose, onConfirm }: { m: any; loading: boolean; onClose: () => void; onConfirm: (body: MerchantBillingBody & { note?: string }) => void }) {
  const [override, setOverride] = useState(false);
  const [f, setF] = useState<BillingForm>(() => formFrom(m, true));
  const [lockOnly, setLockOnly] = useState(!!m.billingLocked);
  const [note, setNote] = useState('');
  const body = (): MerchantBillingBody & { note?: string } => ({
    // Without billingMode the merchant keeps the mode it chose itself.
    ...(override ? formBody(f) : lockOnly !== !!m.billingLocked ? { billingLocked: lockOnly } : {}),
    ...(note.trim() ? { note: note.trim() } : {}),
  });
  return (
    <Modal
      title={`Approve ${m.businessName}?`}
      size="sm"
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <button onClick={onClose} className={`${btnSecondary} flex-1`}>Cancel</button>
          <button onClick={() => onConfirm(body())} disabled={loading || (override && !formValid(f))} className={`${btnSuccess} flex-1`}>
            {loading ? 'Working…' : 'Approve'}
          </button>
        </div>
      }
    >
      <div className="space-y-4 text-sm">
        <p className="text-gray-600">
          This opens live mode. The merchant is emailed: prepaid merchants are told to top up; postpaid merchants are told their invoice period and terms.
        </p>
        <div className="rounded-xl bg-gray-50 px-3 py-2.5 flex items-center gap-2 flex-wrap">
          <span className="text-gray-500">They chose:</span> <span className="font-semibold text-gray-900">{modeText(m)}</span>
          {m.billingMode === 'postpaid' && <span className="text-xs text-gray-500">· due {m.paymentTermsDays ?? 7} days after each invoice</span>}
        </div>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={override} onChange={(e) => setOverride(e.target.checked)} className="w-4 h-4" />
          <span className="font-semibold text-gray-900">Change their billing</span>
        </label>
        {override
          ? <BillingFields f={f} set={setF} wasPostpaid={m.billingMode === 'postpaid'} owed={Number(m.billing?.owed ?? 0)} />
          : <LockSwitch value={lockOnly} onChange={setLockOnly} />}
        <Field label="Note (optional)">
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="e.g. Signed agreement" className={`${inputCls} resize-none`} />
        </Field>
      </div>
    </Modal>
  );
}

function BillingSettingsDialog({ m, owed, loading, onClose, onConfirm }: {
  m: any; owed: number; loading: boolean; onClose: () => void; onConfirm: (body: MerchantBillingBody) => void;
}) {
  const wasPostpaid = m?.billingMode === 'postpaid';
  const [f, setF] = useState<BillingForm>(() => formFrom(m, !wasPostpaid));
  const l = Number(f.limit);
  const modeChanged = f.mode !== (wasPostpaid ? 'postpaid' : 'prepaid');
  return (
    <Modal
      title="Billing settings"
      size="sm"
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <button onClick={onClose} className={`${btnSecondary} flex-1`}>Cancel</button>
          <button onClick={() => onConfirm(formBody(f))} disabled={loading || !formValid(f)} className={`${btnPrimary} flex-1`}>{loading ? 'Saving…' : 'Save'}</button>
        </div>
      }
    >
      <div className="space-y-4 text-sm">
        <BillingFields f={f} set={setF} wasPostpaid={wasPostpaid} owed={owed} />
        {f.mode === 'postpaid' && l > 0 && l <= owed && <Notice tone="amber">That&apos;s at or below what they owe now ({money(owed)}), so their new orders will be refused straight away.</Notice>}
        {modeChanged && <p className="text-xs text-gray-500">The merchant gets a notification and an email about the change.</p>}
      </div>
    </Modal>
  );
}

/** The billing figures for the merchant's mode. */
function BillingCard({ m, billing, onEdit }: { m: any; billing: any; onEdit: () => void }) {
  const postpaid = (m?.billingMode ?? billing?.mode) === 'postpaid';
  const pp = billing?.postpaid ?? {};
  const owed = Number(billing?.owed ?? 0);
  const limit = Number(billing?.creditLimit ?? 0);
  const terms = m?.paymentTermsDays ?? pp.paymentTermsDays ?? 7;
  return (
    <div className="rounded-xl ring-1 ring-gray-200 p-3 mb-4">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2 flex-wrap text-sm">
          <span className="font-semibold text-gray-900">Billing</span>
          <BillingMode m={m} />
          {postpaid && <span className="text-xs text-gray-500">due {terms} day{terms === 1 ? '' : 's'} after each invoice</span>}
          <span className="text-xs text-gray-500 inline-flex items-center gap-1">
            {m?.billingLocked ? <><Lock className="w-3 h-3" /> Only Riderr can change this</> : 'The merchant can change this in the portal'}
          </span>
        </div>
        <button onClick={onEdit} className="text-sm font-semibold text-blue-600 hover:underline inline-flex items-center gap-1"><Gauge className="w-4 h-4" /> Change</button>
      </div>
      {postpaid ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            <MiniStat label="Current period" value={`${money(pp.currentPeriod?.charges ?? 0)} · ${pp.currentPeriod?.deliveries ?? 0}`} />
            <MiniStat label="Invoices due" value={`${money(pp.invoicesDue ?? 0)} · ${pp.openInvoices ?? 0}`} />
            <MiniStat label="Overdue" value={<span className={Number(pp.overdue) > 0 ? 'text-red-700' : ''}>{money(pp.overdue ?? 0)}</span>} />
            <MiniStat label="Credit left" value={limit > 0 ? <span className={nearLimit(owed, limit) ? 'text-red-700' : ''}>{money(billing?.creditAvailable ?? 0)} of {money(limit)}</span> : 'No limit'} />
          </div>
          <p className="text-xs text-gray-500 mt-2">
            Owes {owedText(owed)} in total{billing?.inProgress?.orders ? `, plus ${money(billing.inProgress.fees)} for ${billing.inProgress.orders} deliver${billing.inProgress.orders === 1 ? 'y' : 'ies'} in progress` : ''}.
            {pp.currentPeriod?.invoiceOn && <> Next invoice {lagosDate(pp.currentPeriod.invoiceOn)}.</>}
          </p>
          {Number(pp.overdue) > 0 && <div className="mt-2"><Notice tone="red">{money(pp.overdue)} is overdue, so their new live orders are refused until it&apos;s paid.</Notice></div>}
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-2">
            <MiniStat label="Wallet balance" value={<span className={Number(billing?.balance) < 0 ? 'text-red-700' : ''}>{money(billing?.balance ?? 0)}</span>} />
            <MiniStat label="Available for new orders" value={money(billing?.available ?? 0)} />
            <MiniStat label="In progress" value={`${billing?.inProgress?.orders ?? 0} · ${money(billing?.inProgress?.fees ?? 0)}`} />
          </div>
          {Number(billing?.balance) < 0 && <p className="text-xs text-red-700 mt-2">Negative: they owe {money(Math.abs(billing.balance))} (e.g. from cancellation fees or an adjustment).</p>}
        </>
      )}
    </div>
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
          <p className="text-xs text-gray-500 mt-2">
            + adds to what the merchant owes; − reduces it (payments, top-ups and credits). Online payments are added automatically.
            For postpaid merchants, adjustments appear on the next invoice.
          </p>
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
        <p className="text-gray-600">
          Record a payment made <b>outside the portal</b>, e.g. a bank transfer. It also marks their invoices paid, oldest first. They owe {owedText(owed)} now and will be notified.
        </p>
        <Notice tone="amber">Don&apos;t record online payments (top-ups or invoice payments in the portal) here: they&apos;re added automatically.</Notice>
        <Field label="Amount (₦) *"><input type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} className={inputCls} autoFocus /></Field>
        {valid && n > owed && <Notice tone="blue">That&apos;s more than they owe; the extra stays in their wallet.</Notice>}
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
          {([['reduce', 'Credit', 'Reduces what they owe, e.g. a waived fee'], ['add', 'Extra charge', 'e.g. agreed charge for a failed delivery']] as const).map(([v, l, h]) => (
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

function InvoicesTab({ partnerId, postpaid, onChanged }: { partnerId: string; postpaid: boolean; onChanged?: () => void }) {
  const [status, setStatus] = useState('');
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [notice, setNotice] = useState<{ tone: 'green' | 'red' | 'amber'; text: string } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const fetchRows = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getPartnerInvoices(partnerId, { status, page });
      setRows(res.data ?? []);
      setPages(res.pagination?.pages ?? 1);
      setTotal(res.pagination?.total ?? 0);
    } catch (e) {
      setNotice({ tone: 'red', text: errorText(e) });
    } finally {
      setLoading(false);
    }
  }, [partnerId, status, page]);

  useEffect(() => { fetchRows(); }, [fetchRows]);
  useEffect(() => { setPage(1); }, [status]);

  const invoiceNow = async () => {
    setBusy(true);
    try {
      const res = await api.invoicePartnerNow(partnerId);
      setConfirming(false);
      setNotice({ tone: 'green', text: `Invoice ${res.data?.number ?? ''} issued for ${money(res.data?.total)}. The merchant has been emailed.` });
      fetchRows();
      onChanged?.();
      if (res.data?.id) setOpenId(res.data.id);
    } catch (e: any) {
      setConfirming(false);
      setNotice(e?.code === 'NOTHING_TO_INVOICE'
        ? { tone: 'amber', text: 'Nothing to invoice: there are no charges since the last invoice.' }
        : e?.code === 'NOT_POSTPAID' ? { tone: 'amber', text: 'This merchant is prepaid, so there is nothing to invoice.' } : { tone: 'red', text: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      {notice && <div className="mb-4"><Notice tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</Notice></div>}
      {!postpaid && <div className="mb-4"><Notice tone="blue">This merchant is prepaid, so no new invoices are issued. Invoices from when they were postpaid are still listed.</Notice></div>}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <select value={status} onChange={(e) => setStatus(e.target.value)} className={selectCls}>
          <option value="">All invoices</option>
          <option value="open">Open</option>
          <option value="overdue">Overdue</option>
          <option value="paid">Paid</option>
        </select>
        {postpaid && <button onClick={() => setConfirming(true)} className={`${btnPrimary} sm:ml-auto`}><FileText className="w-4 h-4" /> Invoice now</button>}
      </div>
      {loading ? <LoadingBlock /> : rows.length === 0 ? <EmptyState icon={FileText} text="No invoices" /> : (
        <>
          <InvoiceTable rows={rows} onOpen={setOpenId} />
          <Pagination page={page} totalPages={pages} total={total} onChange={setPage} />
        </>
      )}
      {openId && <InvoiceModal invoiceId={openId} onClose={() => setOpenId(null)} />}
      {confirming && (
        <Modal
          title="Invoice now?"
          size="sm"
          onClose={() => setConfirming(false)}
          footer={
            <div className="flex gap-2">
              <button onClick={() => setConfirming(false)} className={`${btnSecondary} flex-1`}>Cancel</button>
              <button onClick={invoiceNow} disabled={busy} className={`${btnPrimary} flex-1`}>{busy ? 'Issuing…' : 'Issue invoice'}</button>
            </div>
          }
        >
          <p className="text-sm text-gray-600">
            Puts everything not invoiced yet on an invoice now, instead of waiting for the end of the period. Use it when an agreement ends or before switching them to prepaid.
            The merchant is emailed.
          </p>
        </Modal>
      )}
    </div>
  );
}

/** Invoice rows; with showMerchant, also the business name (all-merchants list). */
export function InvoiceTable({ rows, onOpen, showMerchant, onOpenMerchant }: { rows: any[]; onOpen: (id: string) => void; showMerchant?: boolean; onOpenMerchant?: (partnerId: string) => void }) {
  return (
    <div className="overflow-x-auto rounded-xl ring-1 ring-gray-200 bg-white">
      <table className="w-full text-sm">
        <thead className="bg-gray-50 text-left text-xs text-gray-500 uppercase tracking-wide">
          <tr>
            <th className="px-3 py-2">Invoice</th>
            {showMerchant && <th className="px-3 py-2">Merchant</th>}
            <th className="px-3 py-2">Period</th>
            <th className="px-3 py-2">Due</th>
            <th className="px-3 py-2">Status</th>
            <th className="px-3 py-2 text-right">Total</th>
            <th className="px-3 py-2 text-right">Still due</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {rows.map((inv) => (
            <tr key={inv.id} onClick={() => onOpen(inv.id)} className={`cursor-pointer ${inv.status === 'overdue' ? 'bg-red-50/50 hover:bg-red-50' : 'hover:bg-gray-50'}`}>
              <td className="px-3 py-2.5 font-mono text-xs font-semibold text-gray-900 whitespace-nowrap">{inv.number}</td>
              {showMerchant && (
                <td className="px-3 py-2.5">
                  {onOpenMerchant
                    ? <button onClick={(e) => { e.stopPropagation(); onOpenMerchant(inv.partnerId); }} className="text-blue-600 hover:underline font-semibold text-left">{inv.businessName ?? 'Merchant'}</button>
                    : inv.businessName}
                </td>
              )}
              <td className="px-3 py-2.5 whitespace-nowrap text-gray-600">{periodText(inv)}</td>
              <td className={`px-3 py-2.5 whitespace-nowrap ${inv.status === 'overdue' ? 'text-red-700 font-semibold' : 'text-gray-600'}`}>{lagosDate(inv.dueDate)}</td>
              <td className="px-3 py-2.5"><Badge tone={INVOICE_TONE[inv.status] ?? 'gray'}>{humanize(inv.status)}</Badge></td>
              <td className="px-3 py-2.5 text-right tabular-nums">{money(inv.total)}</td>
              <td className={`px-3 py-2.5 text-right tabular-nums font-semibold ${inv.amountDue > 0 ? (inv.status === 'overdue' ? 'text-red-700' : 'text-gray-900') : 'text-emerald-700'}`}>{money(inv.amountDue)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const CHARGE_LABEL: Record<string, string> = { delivery_fee: 'Delivery fee', cancellation_fee: 'Cancellation fee', adjustment: 'Adjustment' };

export function InvoiceModal({ invoiceId, onClose }: { invoiceId: string; onClose: () => void }) {
  const [inv, setInv] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.getMerchantInvoice(invoiceId).then((r) => setInv(r.data)).catch((e) => setError(errorText(e)));
  }, [invoiceId]);
  const t = inv?.totals ?? {};
  return (
    <Modal
      title={inv ? `Invoice ${inv.number}` : 'Invoice'}
      subtitle={inv && <span className="flex flex-wrap items-center gap-1.5 mt-1"><Badge tone={INVOICE_TONE[inv.status] ?? 'gray'}>{humanize(inv.status)}</Badge>{inv.businessName && <span>{inv.businessName}</span>}</span>}
      size="lg"
      onClose={onClose}
    >
      {error ? <Notice tone="red">{error}</Notice> : !inv ? <LoadingBlock /> : (
        <div className="space-y-4 text-sm">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            <MiniStat label="Total" value={money(inv.total)} />
            <MiniStat label="Paid" value={money(inv.amountPaid)} />
            <MiniStat label="Still due" value={<span className={inv.status === 'overdue' ? 'text-red-700' : ''}>{money(inv.amountDue)}</span>} />
            <MiniStat label="Due date" value={lagosDate(inv.dueDate)} />
          </div>
          <InfoGrid items={[
            ['Period', periodText(inv)],
            ['Issued', lagosDate(inv.issuedAt)],
            ['Deliveries', `${t.deliveries ?? 0} · ${money(t.deliveryFees ?? 0)}`],
            ['Cancellation fees', money(t.cancellationFees ?? 0)],
            ['Adjustments', money(t.adjustments ?? 0)],
            ['Paid on', inv.paidAt ? lagosDate(inv.paidAt) : '—'],
          ]} />
          {inv.amountDue > 0 && (
            <p className="text-xs text-gray-500">
              Online payments in the portal are applied automatically. If they paid by bank transfer, use Record payment on the merchant&apos;s Statement tab: it marks invoices paid, oldest first.
            </p>
          )}
          <Section title={`Charges (${inv.charges?.length ?? 0})`}>
            {!inv.charges?.length ? <p className="text-gray-500">No charges.</p> : (
              <div className="overflow-x-auto rounded-xl ring-1 ring-gray-200">
                <table className="w-full text-sm">
                  <tbody className="divide-y divide-gray-100">
                    {inv.charges.map((c: any) => (
                      <tr key={c.id} className="align-top">
                        <td className="px-3 py-2 whitespace-nowrap text-gray-600">{lagosDate(c.createdAt)}</td>
                        <td className="px-3 py-2">
                          <p className="text-gray-900">{c.description || CHARGE_LABEL[c.type] || humanize(c.type)}</p>
                          <p className="text-xs text-gray-500">{[CHARGE_LABEL[c.type] ?? humanize(c.type), c.merchantOrderRef && `Order ${c.merchantOrderRef}`, c.note].filter(Boolean).join(' · ')}</p>
                        </td>
                        <td className={`px-3 py-2 text-right tabular-nums font-semibold whitespace-nowrap ${c.amount < 0 ? 'text-emerald-700' : ''}`}>{c.amount < 0 ? `−${money(Math.abs(c.amount))}` : money(c.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>
        </div>
      )}
    </Modal>
  );
}

function PaymentsTab({ partnerId }: { partnerId: string }) {
  const [status, setStatus] = useState('');
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getPartnerPayments(partnerId, { status, page });
      setRows(res.data ?? []);
      setPages(res.pagination?.pages ?? 1);
      setTotal(res.pagination?.total ?? 0);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [partnerId, status, page]);

  useEffect(() => { fetchRows(); }, [fetchRows]);
  useEffect(() => { setPage(1); }, [status]);

  return (
    <div>
      <p className="text-sm text-gray-500 mb-3">Wallet top-ups and invoice payments made in the developer portal. Successful ones are added to the statement and applied to invoices automatically.</p>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <select value={status} onChange={(e) => setStatus(e.target.value)} className={selectCls}>
          <option value="">All payments</option>
          {['successful', 'pending', 'failed', 'expired'].map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
        </select>
      </div>
      {error && <div className="mb-4"><Notice tone="red">{error}</Notice></div>}
      {loading ? <LoadingBlock /> : rows.length === 0 ? <EmptyState icon={CreditCard} text="No online payments" /> : (
        <>
          <div className="overflow-x-auto rounded-xl ring-1 ring-gray-200">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-xs text-gray-500 uppercase tracking-wide">
                <tr><th className="px-3 py-2">Started</th><th className="px-3 py-2">Reference</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Channel</th><th className="px-3 py-2 text-right">Amount</th></tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.map((p) => (
                  <tr key={p.id} className="align-top">
                    <td className="px-3 py-2.5 whitespace-nowrap text-gray-600">{fmtDateTime(p.createdAt)}</td>
                    <td className="px-3 py-2.5"><CopyText text={p.reference} /></td>
                    <td className="px-3 py-2.5">
                      <Badge tone={PAYMENT_TONE[p.status] ?? 'gray'}>{humanize(p.status)}</Badge>
                      {p.paidAt && <p className="text-xs text-gray-500 mt-0.5">Paid {fmtDateTime(p.paidAt)}</p>}
                      {p.failureReason && <p className="text-xs text-red-700 mt-0.5">{p.failureReason}</p>}
                    </td>
                    <td className="px-3 py-2.5 text-gray-600">{p.channel ? humanize(p.channel) : '—'}</td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{money(p.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} totalPages={pages} total={total} onChange={setPage} />
        </>
      )}
    </div>
  );
}
