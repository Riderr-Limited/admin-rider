'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { RotateCcw, CheckCircle, AlertTriangle, Copy, Phone } from 'lucide-react';
import { api } from '@/lib/api';
import PageHeader from '../PageHeader';
import Pagination from '../Pagination';
import {
  Badge, Card, EmptyState, LoadingBlock, Modal, Notice, Tabs, Field, inputCls,
  btnSecondary, btnSuccess, fmtDateTime, money, humanize,
} from '../ui';

const jobLabel = (job: any) =>
  job?.type === 'commission_overpayment' ? 'Commission overpaid by rider' : `${humanize(job?.type)} ${String(job?.id ?? '').slice(-8)}`;
// Errands produce two kinds of refund: a full refund when cancelled, and item money the rider didn't spend.
const isUnusedItemMoney = (r: any) => /unused item money/i.test(r.reason ?? '');

export default function Refunds({ onChange }: { onChange?: () => void } = {}) {
  const [status, setStatus] = useState<'pending' | 'refunded' | 'all'>('pending');
  const [refunds, setRefunds] = useState<any[]>([]);
  const [totalAmount, setTotalAmount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [notice, setNotice] = useState<{ tone: 'green' | 'red'; text: string } | null>(null);
  const [target, setTarget] = useState<any | null>(null);

  const flash = (tone: 'green' | 'red', text: string) => { setNotice({ tone, text }); setTimeout(() => setNotice(null), 5000); };

  const fetchRefunds = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getRefunds({ status, page });
      setRefunds(res.data?.refunds ?? []);
      setTotalAmount(res.data?.totalAmount ?? 0);
      setTotal(res.data?.pagination?.total ?? 0);
      setTotalPages(res.data?.pagination?.pages ?? 1);
    } catch (e: any) {
      flash('red', e.message);
    } finally {
      setLoading(false);
    }
  }, [status, page]);

  useEffect(() => { fetchRefunds(); }, [fetchRefunds]);
  useEffect(() => { setPage(1); }, [status]);

  const copy = (text: string) => { navigator.clipboard?.writeText(text).then(() => flash('green', 'Copied')).catch(() => {}); };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-[1600px] mx-auto">
      <PageHeader icon={RotateCcw} title="Refunds" subtitle="Cancelled paid jobs waiting for their money back" gradient="from-orange-500 to-amber-600" />

      {notice && <div className="mb-4"><Notice tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</Notice></div>}

      <div className="mb-4">
        <Notice tone="blue">
          Riderr doesn&apos;t send refunds automatically. For each one: refund the card in the Flutterwave dashboard
          (search by the transaction reference) or send a bank transfer, then record it here. Customers are told it takes up to 3 working days.
        </Notice>
      </div>

      <Tabs
        tabs={[{ id: 'pending', label: 'To pay back' }, { id: 'refunded', label: 'Refunded' }, { id: 'all', label: 'All' }]}
        value={status}
        onChange={setStatus}
      />

      {status === 'pending' && total > 0 && (
        <Card className="p-4 sm:p-5 mb-4 flex items-center justify-between">
          <span className="text-sm text-gray-600">{total} refund{total === 1 ? '' : 's'} pending</span>
          <span className="text-xl font-bold tabular-nums">{money(totalAmount)}</span>
        </Card>
      )}

      {loading ? <LoadingBlock /> : refunds.length === 0 ? (
        <EmptyState icon={RotateCcw} text={status === 'pending' ? 'No refunds waiting. All caught up.' : 'No refunds'} />
      ) : (
        <>
          <div className="space-y-3">
            {refunds.map((r) => {
              const done = !!r.refundedAt || r.status === 'refunded' || status === 'refunded';
              return (
                <Card key={r.paymentId} className="p-4 sm:p-5">
                  <div className="flex flex-col md:flex-row md:items-start gap-4">
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-semibold text-gray-900">{r.customer?.name ?? 'Customer'}</p>
                        <Badge tone={r.job?.type === 'commission_overpayment' ? 'violet' : 'gray'}>{jobLabel(r.job)}</Badge>
                        {isUnusedItemMoney(r) && <Badge tone="cyan">Unused item money</Badge>}
                        {r.job?.type === 'errand' && !isUnusedItemMoney(r) && <Badge tone="orange">Cancelled errand: full refund</Badge>}
                        {r.status && <Badge status={r.status} />}
                      </div>
                      <p className="text-xs text-gray-500">
                        {r.customer?.phone && <a href={`tel:${r.customer.phone}`} className="text-blue-600 inline-flex items-center gap-0.5 mr-2"><Phone className="w-3 h-3" />{r.customer.phone}</a>}
                        {r.customer?.email}
                      </p>
                      <p className="text-sm text-gray-700">{r.reason}</p>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500">
                        <span>{humanize(r.paymentMethod)}</span>
                        {r.transactionReference && (
                          <button onClick={() => copy(r.transactionReference)} className="font-mono inline-flex items-center gap-1 hover:text-blue-700" title="Copy reference">
                            {r.transactionReference} <Copy className="w-3 h-3" />
                          </button>
                        )}
                        {r.flutterwaveTransactionId && <span className="font-mono">FLW {r.flutterwaveTransactionId}</span>}
                        <span>Requested {fmtDateTime(r.requestedAt)}</span>
                        {r.refundedAt && <span>Refunded {fmtDateTime(r.refundedAt)}</span>}
                        {r.refund?.reference && <span className="font-mono">Ref {r.refund.reference}</span>}
                      </div>
                    </div>
                    <div className="flex md:flex-col items-center md:items-end justify-between gap-2 md:min-w-[180px]">
                      <div className="md:text-right">
                        <p className="text-xl font-bold tabular-nums">{money(r.refundAmount)}</p>
                        <p className="text-xs text-gray-500">
                          of {money(r.paidAmount)}{r.cancellationFee ? ` · fee ${money(r.cancellationFee)} kept` : ''}
                        </p>
                      </div>
                      {!done && (
                        <button onClick={() => setTarget(r)} className={`${btnSuccess} !py-2`}><CheckCircle className="w-4 h-4" /> Record refund</button>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
          <Pagination page={page} totalPages={totalPages} total={total} onChange={setPage} />
        </>
      )}

      {target && (
        <CompleteRefundModal
          refund={target}
          onClose={() => setTarget(null)}
          onDone={() => { setTarget(null); flash('green', 'Refund recorded and customer notified'); fetchRefunds(); onChange?.(); }}
        />
      )}
    </div>
  );
}

function CompleteRefundModal({ refund, onClose, onDone }: { refund: any; onClose: () => void; onDone: () => void }) {
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // A completed job whose earnings sit in the rider's balance is refused (IN_RIDER_BALANCE) unless the
  // admin chooses to take the money back out of that balance.
  const [inRiderBalance, setInRiderBalance] = useState(false);
  const [takeFromBalance, setTakeFromBalance] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await api.completeRefund(refund.paymentId, reference.trim(), note.trim() || undefined, takeFromBalance);
      onDone();
    } catch (e: any) {
      if (e.code === 'IN_RIDER_BALANCE') {
        setInRiderBalance(true);
        setError("The rider's earnings for this job are in their Riderr balance. To refund anyway, tick the box below to take the money out of that balance.");
      } else if (e.code === 'PAYOUT_IN_PROGRESS') {
        setError("The rider is withdrawing this money right now. Try again in a few minutes.");
      } else {
        setError(e.message);
      }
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
          <button onClick={submit} disabled={busy || !sent || !reference.trim() || (inRiderBalance && !takeFromBalance)} className={`${btnSuccess} flex-1`}>{busy ? 'Saving…' : 'Record refund'}</button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="bg-gray-50 rounded-xl p-4">
          <p className="text-xs text-gray-500">Pay back to {refund.customer?.name ?? 'customer'}</p>
          <p className="text-2xl font-bold tabular-nums">{money(refund.refundAmount)}</p>
          <p className="text-xs text-gray-500 font-mono">{refund.transactionReference}</p>
        </div>
        <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 ring-1 ring-amber-200 cursor-pointer text-sm text-amber-900">
          <input type="checkbox" checked={sent} onChange={e => setSent(e.target.checked)} className="w-4 h-4 mt-0.5 accent-amber-600" />
          <span><AlertTriangle className="w-4 h-4 inline -mt-0.5 mr-1" />I have already sent {money(refund.refundAmount)} back through Flutterwave or a bank transfer. Recording it here does not move money.</span>
        </label>
        <Field label="Refund reference *" hint="The Flutterwave refund ID or bank transfer reference">
          <input value={reference} onChange={e => setReference(e.target.value)} placeholder="e.g. FLW-REFUND-889" className={inputCls} />
        </Field>
        <Field label="Note">
          <textarea value={note} onChange={e => setNote(e.target.value)} rows={2} placeholder="e.g. Refunded from Flutterwave dashboard" className={`${inputCls} resize-none`} />
        </Field>
        {error && <Notice tone="red">{error}</Notice>}
        {inRiderBalance && (
          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50 ring-1 ring-red-200 cursor-pointer text-sm text-red-900">
            <input type="checkbox" checked={takeFromBalance} onChange={e => setTakeFromBalance(e.target.checked)} className="w-4 h-4 mt-0.5 accent-red-600" />
            <span>Take this job&apos;s earnings out of the rider&apos;s balance and record the refund.</span>
          </label>
        )}
      </div>
    </Modal>
  );
}
