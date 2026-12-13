'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { Wallet, AlertTriangle, HelpCircle, CheckCircle, RotateCcw } from 'lucide-react';
import { api } from '@/lib/api';
import Pagination from './Pagination';
import { Badge, Card, EmptyState, LoadingBlock, Modal, Notice, Tabs, btnSecondary, btnSuccess, fmtDateTime, money, humanize, errorText } from './ui';

// What to do about a failed withdrawal, by failureCode. Only PAYOUT_BANK_DETAILS is on the rider's side.
const FAILURE_FIX: Record<string, string> = {
  PAYOUT_BALANCE_LOW: 'Fund the NGN payout balance in Flutterwave (or settle collections to the Flutterwave balance).',
  PAYOUT_IP_NOT_WHITELISTED: "Flutterwave only accepts transfers from whitelisted IPs and Render's IP changes. Set FLW_PROXY_URL (static-IP proxy) on Render and whitelist its IP. See the payout setup check at the top.",
  PAYOUT_NOT_ENABLED: 'Ask Flutterwave to enable transfers on the live account. Flutterwave also says "Please contact your account administrator" when the IP isn\'t whitelisted, so check the IPs in the payout setup check too.',
  PAYOUT_KEY_REJECTED: 'Check FLW_SECRET_KEY on Render.',
  PAYOUT_BANK_DETAILS: "The rider's bank refused it. The rider needs to fix their bank account.",
};

const STUCK_MINUTES = 10;
const riderOf = (w: any) => w.rider ?? w.driver ?? { name: w.riderName ?? w.driverId?.userId?.name, phone: w.riderPhone ?? w.driverId?.userId?.phone };
const isStuck = (w: any) => w.status === 'processing' && Date.now() - new Date(w.updatedAt ?? w.createdAt).getTime() > STUCK_MINUTES * 60_000;

type Status = 'unsure' | 'failed' | 'processing' | 'paid';

export default function RiderWithdrawals({ kind, initialStatus = 'unsure', onChange }: {
  kind: 'earnings' | 'bonus'; initialStatus?: Status; onChange?: () => void;
}) {
  const [status, setStatus] = useState<Status>(initialStatus);
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [notice, setNotice] = useState<{ tone: 'green' | 'red'; text: string } | null>(null);
  const [resolveTarget, setResolveTarget] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);

  const flash = (tone: 'green' | 'red', text: string) => { setNotice({ tone, text }); setTimeout(() => setNotice(null), 8000); };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getRiderWithdrawals({ kind, status, page });
      const list = res.data?.withdrawals ?? res.data?.items ?? res.data ?? [];
      setItems(Array.isArray(list) ? list : []);
      const pg = res.pagination ?? res.data?.pagination;
      setTotal(pg?.total ?? 0);
      setTotalPages(pg?.pages ?? 1);
    } catch (e: any) { flash('red', errorText(e)); } finally { setLoading(false); }
  }, [kind, status, page]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [status]);

  const resolve = async (sent: boolean) => {
    setBusy(true);
    try {
      await api.resolveRiderWithdrawal(resolveTarget._id, sent);
      flash('green', sent ? 'Marked as sent; the jobs are now paid.' : "Money put back in the rider's balance; they can withdraw again.");
      setResolveTarget(null);
      load();
      onChange?.();
    } catch (e: any) {
      flash('red', e.code === 'NOT_UNSURE' ? `This withdrawal can't be resolved yet: it's only resolvable when unsure, or after ${STUCK_MINUTES} minutes stuck in processing.` : errorText(e));
      setResolveTarget(null);
    } finally { setBusy(false); }
  };

  return (
    <>
      {notice && <div className="mb-4"><Notice tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</Notice></div>}
      <Tabs
        tabs={[{ id: 'unsure', label: 'To check' }, { id: 'failed', label: 'Failed' }, { id: 'processing', label: 'Processing' }, { id: 'paid', label: 'Paid' }] as { id: Status; label: string }[]}
        value={status}
        onChange={setStatus}
      />
      {status === 'unsure' && (
        <div className="mb-4"><Notice tone="amber">
          The transfer request timed out, so the money may or may not have gone. The rider&apos;s jobs are held until you check the
          transfer in Flutterwave and say whether it was sent. Withdrawals stuck in Processing for over {STUCK_MINUTES} minutes are resolved the same way.
        </Notice></div>
      )}
      {status === 'failed' && (
        <div className="mb-4"><Notice tone="blue">The money stays in the rider&apos;s balance and they can try again. Fix the cause shown on each one first.</Notice></div>
      )}

      {loading ? <LoadingBlock /> : items.length === 0 ? <EmptyState icon={Wallet} text={status === 'unsure' ? 'No withdrawals to check' : `No ${status} withdrawals`} /> : (
        <>
          <div className="space-y-3">
            {items.map((w) => {
              const rider = riderOf(w);
              const canResolve = w.status === 'unsure' || isStuck(w);
              const fix = w.failureCode ? FAILURE_FIX[w.failureCode] : null;
              return (
                <Card key={w._id} className="p-4">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-semibold text-gray-900">{rider?.name ?? 'Rider'}</p>
                        <Badge status={w.status} />
                        {isStuck(w) && <Badge tone="orange">Stuck</Badge>}
                        {w.failureCode && <Badge tone="red">{humanize(w.failureCode.replace(/^PAYOUT_/, ''))}</Badge>}
                      </div>
                      <p className="text-xs text-gray-500">
                        {rider?.phone ?? ''}
                        {(w.bank?.bankName ?? w.bankName) ? ` · ${w.bank?.bankName ?? w.bankName}` : ''}
                        {(w.bank?.last4 ?? w.accountLast4) ? ` •••• ${w.bank?.last4 ?? w.accountLast4}` : ''}
                        {w.jobs != null ? ` · ${Array.isArray(w.jobs) ? w.jobs.length : w.jobs} job${(Array.isArray(w.jobs) ? w.jobs.length : w.jobs) === 1 ? '' : 's'}` : ''}
                        {' · '}{fmtDateTime(w.createdAt)}
                      </p>
                      {fix && <p className="text-sm text-gray-800 mt-1"><b>Fix:</b> {fix}</p>}
                      {w.error && <p className="text-xs text-red-700 mt-1 flex items-start gap-1"><AlertTriangle className="w-3.5 h-3.5 mt-px flex-shrink-0" />{w.error}</p>}
                    </div>
                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2">
                      <div className="text-right text-sm">
                        <p className="font-bold tabular-nums">{money(w.amountSent ?? w.amount)}</p>
                        <p className="text-xs text-gray-500">{money(w.amount)}{w.commissionDeducted ? ` − ${money(w.commissionDeducted)} commission` : ''}</p>
                      </div>
                      {canResolve && (
                        <button onClick={() => setResolveTarget(w)} className={`${btnSecondary} !py-1.5 !text-orange-700`}><HelpCircle className="w-4 h-4" /> Resolve</button>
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

      {resolveTarget && (
        <Modal
          title="Did this transfer go?"
          size="sm"
          onClose={() => setResolveTarget(null)}
          footer={
            <div className="flex flex-col gap-2">
              <button onClick={() => resolve(true)} disabled={busy} className={btnSuccess}><CheckCircle className="w-4 h-4" /> Yes, Flutterwave shows it was sent</button>
              <button onClick={() => resolve(false)} disabled={busy} className={btnSecondary}><RotateCcw className="w-4 h-4" /> No, it didn&apos;t go: return it to the balance</button>
            </div>
          }
        >
          <div className="space-y-3 text-sm text-gray-700">
            <p>{money(resolveTarget.amountSent ?? resolveTarget.amount)} to {riderOf(resolveTarget)?.name ?? 'the rider'}{(resolveTarget.bank?.last4 ?? resolveTarget.accountLast4) ? ` (account •••• ${resolveTarget.bank?.last4 ?? resolveTarget.accountLast4})` : ''}, started {fmtDateTime(resolveTarget.createdAt)}.</p>
            <p>Find the transfer in the Flutterwave dashboard first. Answer <b>No</b> only if no transfer went out; otherwise the rider can withdraw the same money twice.</p>
          </div>
        </Modal>
      )}
    </>
  );
}
