'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { DollarSign, RotateCcw, Eye, Download, AlertTriangle, RefreshCw } from 'lucide-react';
import { api } from '@/lib/api';
import PageHeader from '../PageHeader';
import Pagination from '../Pagination';
import {
  Badge, Card, EmptyState, LoadingBlock, Modal, InfoGrid, Section, Notice, Field, FilterBar,
  selectCls, inputCls, btnSecondary, btnDanger, iconBtn, fmtDate, fmtDateTime, money, humanize, downloadCsv, paidWith, errorText,
} from '../ui';

const refOf = (p: any) => p.transactionReference ?? p.paystackReference ?? p.gatewayReference ?? p._id?.slice(-10);
const isErrand = (p: any) => !!p.errandId || p.metadata?.kind === 'errand';
// How the payment was confirmed (metadata.confirmedBy).
const CONFIRMED_BY: Record<string, string> = {
  webhook: 'Flutterwave webhook',
  gateway_check: 'Riderr asked Flutterwave',
  card: 'Card authorisation', otp: 'OTP', pin: 'PIN',
};
// Why Riderr's own check marked it failed (metadata.failureCode). Re-checked for 24 hours; money that arrives later is still accepted.
const GATEWAY_FAILURE: Record<string, string> = {
  GATEWAY_FAILED: 'Flutterwave said the payment failed or was cancelled.',
  TRANSFER_EXPIRED: 'The one-off transfer account expired with nothing received.',
};
// The reference to ask Flutterwave about: the one actually paid, else the payment's own, else a reopened checkout's.
const verifyRefOf = (p: any): string | undefined =>
  p.metadata?.paidWithReference ?? p.transactionReference ?? p.reference ?? (p.checkoutRefs ?? [])[0];
const isManualTransfer = (p: any) => p.paymentMethod === 'manual_bank_transfer';
const canVerify = (p: any) => !!verifyRefOf(p) && !isManualTransfer(p) && ['pending', 'processing', 'failed'].includes(p.status);
const refundStatusOf = (p: any) => p.refundStatus ?? (p.refund?.status && p.refund.status !== 'none' ? p.refund.status : null);

export default function Payments({ initialPaymentId, onConsumeInitialPaymentId }: {
  initialPaymentId?: string | null; onConsumeInitialPaymentId?: () => void;
} = {}) {
  const [payments, setPayments] = useState<any[]>([]);
  const [companies, setCompanies] = useState<any[]>([]);
  const [totals, setTotals] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('');
  const [companyId, setCompanyId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [minAmount, setMinAmount] = useState('');
  const [maxAmount, setMaxAmount] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [selected, setSelected] = useState<any | null>(null);
  const [refundTarget, setRefundTarget] = useState<any | null>(null);
  const [notice, setNotice] = useState<{ tone: 'green' | 'red'; text: string } | null>(null);
  const [exporting, setExporting] = useState(false);
  const limit = 15;

  const [verifying, setVerifying] = useState(false);
  const flash = (tone: 'green' | 'red', text: string) => { setNotice({ tone, text }); setTimeout(() => setNotice(null), 8000); };

  useEffect(() => { api.getCompanies({ limit: 100 }).then(r => setCompanies(r.data ?? [])).catch(() => {}); }, []);

  const fetchPayments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getPayments({
        page, limit, status, companyId, startDate, endDate: endDate ? `${endDate}T23:59:59` : '', minAmount, maxAmount,
      });
      setPayments(res.data ?? []);
      setTotals(res.totals ?? null);
      setTotal(res.pagination?.total ?? 0);
      setTotalPages(res.pagination?.pages ?? 1);
    } catch (e: any) {
      flash('red', e.message);
    } finally {
      setLoading(false);
    }
  }, [page, status, companyId, startDate, endDate, minAmount, maxAmount]);

  useEffect(() => { fetchPayments(); }, [fetchPayments]);
  useEffect(() => { setPage(1); }, [status, companyId, startDate, endDate, minAmount, maxAmount]);

  const openPayment = async (id: string) => {
    try {
      const res = await api.getPaymentById(id);
      setSelected(res.data);
    } catch (e: any) { flash('red', e.message); }
  };

  // Opened from a notification (e.g. "Payment amount doesn't match").
  useEffect(() => {
    if (initialPaymentId) { openPayment(initialPaymentId); onConsumeInitialPaymentId?.(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPaymentId]);

  // GET /payments/verify/:reference asks Flutterwave and applies the answer straight away.
  const verify = async (p: any) => {
    const ref = verifyRefOf(p);
    if (!ref) return;
    setVerifying(true);
    try {
      const res = await api.verifyPayment(ref);
      const st = res.data?.status;
      if (st === 'successful') flash('green', 'Flutterwave confirms this payment. It is now marked paid.');
      else if (res.code === 'AMOUNT_MISMATCH' || res.data?.code === 'AMOUNT_MISMATCH') flash('red', res.message ?? res.data?.message ?? 'The customer paid less than the fare. It stays pending.');
      else flash('green', 'Not paid yet: Flutterwave has no completed payment for it.');
    } catch (e: any) {
      flash('red', e.code === 'PAYMENT_FAILED' ? 'Flutterwave says this payment failed. It is now marked failed.' : errorText(e));
    } finally {
      setVerifying(false);
      openPayment(p._id);
      fetchPayments();
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const res = await api.exportData('payments', { startDate, endDate });
      downloadCsv(`payments-${new Date().toISOString().slice(0, 10)}.csv`, res.data?.data ?? []);
    } catch (e: any) { flash('red', e.message); } finally { setExporting(false); }
  };

  // A payment already paid out to a rider can't be refunded here: recover the money from the rider or company first.
  const canRefund = (p: any) => p.status === 'successful' && !refundStatusOf(p) && p.metadata?.payoutStatus !== 'paid';

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-[1600px] mx-auto">
      <PageHeader
        icon={DollarSign}
        title="Payments"
        subtitle="Transactions, platform fees, company payouts and refunds"
        gradient="from-emerald-500 to-green-600"
        action={<button onClick={handleExport} disabled={exporting} className={btnSecondary}><Download className="w-4 h-4" /> {exporting ? 'Exporting…' : 'Export CSV'}</button>}
      />

      {notice && <div className="mb-4"><Notice tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</Notice></div>}

      {totals && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 mb-5">
          {[
            { label: 'Successful volume', value: totals.totalAmount, bar: 'from-blue-500 to-blue-600' },
            { label: 'Platform fees', value: totals.totalPlatformFees, bar: 'from-violet-500 to-purple-600' },
            { label: 'Company share', value: totals.totalCompanyRevenue, bar: 'from-emerald-500 to-green-600' },
          ].map((t) => (
            <Card key={t.label} className="relative p-4 sm:p-5 overflow-hidden">
              <div className={`absolute top-0 inset-x-0 h-1 bg-gradient-to-r ${t.bar}`} />
              <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">{t.label}</p>
              <p className="text-xl sm:text-2xl font-bold text-gray-900 tabular-nums mt-1">{money(t.value)}</p>
              <p className="text-xs text-gray-400 mt-0.5">Matching current filters</p>
            </Card>
          ))}
        </div>
      )}

      <FilterBar>
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-3 w-full">
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={selectCls}>
            <option value="">All statuses</option>
            {['successful', 'pending', 'processing', 'failed', 'refunded'].map(s => <option key={s} value={s}>{humanize(s)}</option>)}
          </select>
          <select value={companyId} onChange={(e) => setCompanyId(e.target.value)} className={selectCls}>
            <option value="">All companies</option>
            {companies.map(c => <option key={c._id} value={c._id}>{c.name}</option>)}
          </select>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={selectCls} aria-label="From date" />
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className={selectCls} aria-label="To date" />
          <input type="number" min={0} placeholder="Min ₦" value={minAmount} onChange={(e) => setMinAmount(e.target.value)} className={`${selectCls} sm:w-28`} />
          <input type="number" min={0} placeholder="Max ₦" value={maxAmount} onChange={(e) => setMaxAmount(e.target.value)} className={`${selectCls} sm:w-28`} />
        </div>
      </FilterBar>

      {loading ? <LoadingBlock /> : payments.length === 0 ? <EmptyState icon={DollarSign} text="No payments match these filters" /> : (
        <>
          <Card className="hidden lg:block overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-left">
                  <tr>
                    {['Reference', 'Customer', 'Company', 'Paid with', 'Amount', 'Fee', 'Status', 'Date', ''].map(h => (
                      <th key={h} className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {payments.map((p) => (
                    <tr key={p._id} className="hover:bg-gray-50">
                      <td className="px-4 py-3 max-w-[180px]">
                        <p className="font-mono text-xs text-blue-700 truncate">{refOf(p)}</p>
                        {isErrand(p) && <Badge tone="violet" className="mt-0.5">Errand</Badge>}
                      </td>
                      <td className="px-4 py-3"><p className="font-medium text-gray-900 truncate max-w-[160px]">{p.customerId?.name ?? '—'}</p><p className="text-xs text-gray-500 truncate max-w-[160px]">{p.customerId?.email ?? ''}</p></td>
                      <td className="px-4 py-3 text-gray-700 truncate max-w-[140px]">{p.companyId?.name ?? '—'}</td>
                      <td className={`px-4 py-3 whitespace-nowrap ${p.paymentMethod === 'checkout' ? 'text-amber-700' : 'text-gray-700'}`}>{paidWith(p.paymentMethod)}</td>
                      <td className="px-4 py-3 font-semibold tabular-nums whitespace-nowrap">{money(p.amount)}</td>
                      <td className="px-4 py-3 text-gray-600 tabular-nums whitespace-nowrap">{money(p.platformFee)}</td>
                      <td className="px-4 py-3"><div className="flex flex-wrap gap-1"><Badge status={p.status} />{p.metadata?.amountMismatch && <Badge tone="red">Paid too little</Badge>}{p.metadata?.paidAfterCancel && <Badge tone="orange">Paid after cancel</Badge>}{refundStatusOf(p) && <Badge tone="orange">Refund {humanize(refundStatusOf(p))}</Badge>}{p.metadata?.payoutStatus && <Badge status={p.metadata.payoutStatus}>Payout {humanize(p.metadata.payoutStatus)}</Badge>}</div></td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{fmtDate(p.createdAt)}</td>
                      <td className="px-4 py-3">
                        <div className="flex gap-0.5">
                          <button onClick={() => openPayment(p._id)} className={iconBtn} title="Details"><Eye className="w-4 h-4 text-gray-600" /></button>
                          {canRefund(p) && <button onClick={() => setRefundTarget(p)} className={iconBtn} title="Record refund"><RotateCcw className="w-4 h-4 text-orange-600" /></button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="lg:hidden space-y-3">
            {payments.map((p) => (
              <Card key={p._id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-900 truncate">{p.customerId?.name ?? 'Customer'}</p>
                    <p className="font-mono text-[11px] text-gray-500 truncate">{refOf(p)}</p>
                  </div>
                  <p className="text-base font-bold tabular-nums">{money(p.amount)}</p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 mt-2 text-xs text-gray-500">
                  <Badge status={p.status} />
                  {p.metadata?.amountMismatch && <Badge tone="red">Paid too little</Badge>}
                  {p.metadata?.paidAfterCancel && <Badge tone="orange">Paid after cancel</Badge>}
                  {refundStatusOf(p) && <Badge tone="orange">Refund {humanize(refundStatusOf(p))}</Badge>}
                  {isErrand(p) && <Badge tone="violet">Errand</Badge>}
                  <span>{paidWith(p.paymentMethod)} · fee {money(p.platformFee)} · {fmtDate(p.createdAt)}</span>
                </div>
                <div className="flex justify-end gap-2 mt-3 pt-2 border-t border-gray-100">
                  {canRefund(p) && <button onClick={() => setRefundTarget(p)} className={`${btnSecondary} !py-1.5 !text-orange-700`}><RotateCcw className="w-4 h-4" /> Refund</button>}
                  <button onClick={() => openPayment(p._id)} className={`${btnSecondary} !py-1.5`}><Eye className="w-4 h-4" /> Details</button>
                </div>
              </Card>
            ))}
          </div>

          <Pagination page={page} totalPages={totalPages} total={total} onChange={setPage} />
        </>
      )}

      {selected && (
        <Modal title="Payment details" subtitle={<Badge status={selected.status} />} size="lg" onClose={() => setSelected(null)}
          footer={(canRefund(selected) || canVerify(selected)) && (
            <div className="flex flex-wrap gap-2">
              {canVerify(selected) && (
                <button onClick={() => verify(selected)} disabled={verifying} className={btnSecondary}>
                  <RefreshCw className={`w-4 h-4 ${verifying ? 'animate-spin' : ''}`} /> {verifying ? 'Checking…' : 'Check with Flutterwave now'}
                </button>
              )}
              {canRefund(selected) && <button onClick={() => { setRefundTarget(selected); setSelected(null); }} className={`${btnSecondary} !text-orange-700 sm:ml-auto`}><RotateCcw className="w-4 h-4" /> Record refund</button>}
            </div>
          )}
        >
          {selected.metadata?.amountMismatch && (() => {
            const m = selected.metadata.amountMismatch;
            return (
              <div className="mb-5 p-4 rounded-2xl bg-red-50 ring-1 ring-red-600/20 text-sm text-red-900 space-y-2">
                <p className="font-semibold flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" /> The customer paid less than the fare</p>
                <p>Expected <b>{money(m.expected)}</b>, received <b>{money(m.received, m.currency ?? 'NGN')}</b>{m.currency && m.currency !== 'NGN' ? ` (in ${m.currency}, not NGN)` : ''}{m.at ? ` on ${fmtDateTime(m.at)}` : ''}. The payment stays pending and the job isn&apos;t sent to riders.</p>
                <ol className="list-decimal ml-5 space-y-0.5">
                  <li>Find the transaction in the Flutterwave dashboard by <span className="font-mono">{m.reference ?? verifyRefOf(selected)}</span>.</li>
                  <li>Contact the customer. Either they pay the difference with a new booking and you refund this payment, or you refund it in full.</li>
                </ol>
                <p className="text-xs">Nothing is marked paid automatically.</p>
              </div>
            );
          })()}
          {selected.metadata?.paidAfterCancel && (
            <div className="mb-5"><Notice tone="amber">Money arrived after the booking was cancelled. It&apos;s in the refund queue; pay it back from the Refunds page.</Notice></div>
          )}
          {isManualTransfer(selected) && (
            <div className="mb-5"><Notice tone="blue">Paid by transfer to Riderr&apos;s own account. Flutterwave can&apos;t see these, so they&apos;re never marked failed automatically. Check the bank statement by hand.</Notice></div>
          )}
          <Section title="Transaction">
            <InfoGrid items={[
              ['Amount', <b key="a">{money(selected.amount, selected.currency)}</b>],
              ['Platform fee', money(selected.platformFee)],
              ['Company share', money(selected.companyAmount)],
              ['Gateway', humanize(selected.gateway)],
              ['Paid with', paidWith(selected.paymentMethod)],
              ['Type', humanize(selected.paymentType)],
              ['Reference', <span key="r" className="font-mono text-xs break-all">{refOf(selected)}</span>],
              ['Paid at', fmtDateTime(selected.paidAt)],
              ['Verified at', fmtDateTime(selected.verifiedAt)],
              ['Created', fmtDateTime(selected.createdAt)],
            ]} />
          </Section>
          {(selected.metadata?.confirmedBy || selected.metadata?.paidWithReference || selected.metadata?.lastGatewayCheckAt || selected.metadata?.failedBy) && (
            <Section title="Confirmation">
              <InfoGrid items={[
                ['Confirmed by', selected.metadata?.confirmedBy ? (CONFIRMED_BY[selected.metadata.confirmedBy] ?? humanize(selected.metadata.confirmedBy)) : '—'],
                ['Reference actually paid', <span key="pw" className="font-mono text-xs break-all">{selected.metadata?.paidWithReference ?? '—'}</span>],
                ['Last checked with Flutterwave', fmtDateTime(selected.metadata?.lastGatewayCheckAt)],
                ...(selected.metadata?.failedBy === 'gateway_check'
                  ? [['Marked failed by Riderr\'s check', `${GATEWAY_FAILURE[selected.metadata.failureCode] ?? humanize(selected.metadata.failureCode)} Re-checked for 24 hours; money that arrives later is still accepted.`] as [string, string]]
                  : []),
              ]} />
            </Section>
          )}

          <Section title="Parties">
            <InfoGrid items={[
              ['Customer', `${selected.customerId?.name ?? '—'} ${selected.customerId?.email ? `(${selected.customerId.email})` : ''}`],
              ['Rider', selected.driverId?.userId?.name ?? '—'],
              ['Company', selected.companyId?.name ?? '—'],
              isErrand(selected)
                ? ['Errand', <span key="e" className="font-mono text-xs">{selected.errandId?.referenceId ?? selected.errandId?._id ?? selected.errandId ?? '—'}</span>]
                : ['Delivery', <span key="d" className="font-mono text-xs">{selected.deliveryId?.referenceId ?? selected.deliveryId?._id ?? selected.deliveryId ?? '—'}</span>],
            ]} />
          </Section>
          {(selected.checkoutRefs ?? []).length > 0 && (
            <Section title="Other checkout references">
              <p className="text-xs text-gray-500 mb-2">The customer reopened the checkout page. Search Flutterwave by these too.</p>
              <ul className="space-y-1">
                {selected.checkoutRefs.map((r: string) => <li key={r} className="font-mono text-xs break-all">{r}</li>)}
              </ul>
            </Section>
          )}
          {isErrand(selected) && (
            <Section title="Errand money">
              <InfoGrid items={[
                ['Item money', money(selected.metadata?.itemMoney)],
                ['Delivery fee', money(selected.metadata?.deliveryFee)],
                ['Item money to rider', <Badge key="ims" status={selected.metadata?.itemMoneyStatus ?? 'not_sent'} />],
                ['Unused money refund', selected.metadata?.unusedRefundId ? <span key="u" className="font-mono text-xs">{String(selected.metadata.unusedRefundId).slice(-8)}</span> : '—'],
                ['Rider kept more than their fee', selected.metadata?.errandDebtRecorded ? `${money(selected.metadata.errandDebtRecorded)} added to commission owed` : '—'],
              ]} />
            </Section>
          )}
          <Section title="Escrow & settlement">
            <InfoGrid items={[
              ['Split type', humanize(selected.escrowDetails?.splitType)],
              ['Platform %', selected.escrowDetails?.platformPercentage != null ? `${selected.escrowDetails.platformPercentage}%` : '—'],
              ['Settled to company', selected.escrowDetails?.settledToCompany ? `Yes, ${fmtDate(selected.escrowDetails.settlementDate)}` : 'No'],
              ['Payout to rider', humanize(selected.metadata?.payoutStatus ?? 'not paid out yet')],
            ]} />
          </Section>
          {(refundStatusOf(selected) || selected.failureReason || selected.errorMessage) && (
            <Section title="Refund / errors">
              <InfoGrid items={[
                ['Refund status', humanize(refundStatusOf(selected))],
                ['Refund amount', money(selected.refundAmount ?? selected.refund?.amount)],
                ['Refund reason', selected.refundReason ?? selected.refund?.reason ?? '—'],
                ['Failure reason', selected.failureReason ?? selected.errorMessage ?? '—'],
              ]} />
            </Section>
          )}
          {(selected.auditLog ?? []).length > 0 && (
            <Section title="Audit log">
              <ul className="text-sm divide-y divide-gray-100 -my-1">
                {selected.auditLog.map((a: any, i: number) => (
                  <li key={i} className="py-1.5 flex justify-between gap-3">
                    <span>
                      {humanize(a.action)}
                      {a.details?.source && <span className="text-gray-500"> · {CONFIRMED_BY[a.details.source] ?? humanize(a.details.source)}</span>}
                      {(a.details?.reason ?? a.reason) && <span className="text-gray-500"> · {a.details?.reason ?? a.reason}</span>}
                    </span>
                    <span className="text-xs text-gray-500 flex-shrink-0">{fmtDateTime(a.timestamp ?? a.at)}</span>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </Modal>
      )}

      {refundTarget && (
        <RefundModal
          payment={refundTarget}
          onClose={() => setRefundTarget(null)}
          onDone={() => { setRefundTarget(null); flash('green', 'Refund recorded and customer notified. Make sure the money was sent back through Flutterwave.'); fetchPayments(); }}
        />
      )}
    </div>
  );
}

function RefundModal({ payment, onClose, onDone }: { payment: any; onClose: () => void; onDone: () => void }) {
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await api.issueRefund(payment._id, reason.trim(), amount ? Number(amount) : undefined, reference.trim() || undefined);
      onDone();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Record refund"
      size="sm"
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <button onClick={onClose} className={`${btnSecondary} flex-1`}>Cancel</button>
          <button onClick={submit} disabled={busy || !reason.trim() || (!!amount && Number(amount) > payment.amount)} className={`${btnDanger} flex-1`}>{busy ? 'Saving…' : 'Record refund'}</button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="bg-gray-50 rounded-xl p-4">
          <p className="text-xs text-gray-500">Original payment</p>
          <p className="text-xl font-bold tabular-nums">{money(payment.amount)}</p>
          <p className="text-xs text-gray-500">{payment.customerId?.name ?? ''}</p>
        </div>
        <div className="flex items-start gap-2 bg-amber-50 ring-1 ring-amber-200 rounded-xl px-3 py-2.5 text-xs text-amber-800">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          This only records the refund and notifies the customer. It does not send money back: refund the card in the Flutterwave dashboard (or by bank transfer) first. Pending refunds are easier to handle from the Refunds page.
        </div>
        <Field label="Amount" hint="Leave blank to refund the full amount">
          <input type="number" min={1} max={payment.amount} value={amount} onChange={e => setAmount(e.target.value)} placeholder={String(payment.amount)} className={inputCls} />
        </Field>
        <Field label="Refund reference" hint="The Flutterwave refund ID or bank transfer reference">
          <input value={reference} onChange={e => setReference(e.target.value)} placeholder="e.g. FLW-REFUND-889" className={inputCls} />
        </Field>
        <Field label="Reason *">
          <textarea value={reason} onChange={e => setReason(e.target.value)} rows={3} placeholder="e.g. Item not delivered" className={`${inputCls} resize-none`} />
        </Field>
        {error && <Notice tone="red">{error}</Notice>}
      </div>
    </Modal>
  );
}
