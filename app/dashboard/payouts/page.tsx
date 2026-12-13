'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { Send, RefreshCw, AlertTriangle } from 'lucide-react';
import { api, type ApiError } from '@/lib/api';
import PageHeader from '../PageHeader';
import Pagination from '../Pagination';
import RiderWithdrawals from '../RiderWithdrawals';
import PayoutSetupCheck from '../PayoutSetupCheck';
import { Badge, Card, EmptyState, LoadingBlock, Modal, Notice, Tabs, btnSecondary, btnDanger, fmtDateTime, money, humanize, errorText } from '../ui';

const ACTION_TEXT: Record<string, string> = {
  rider_add_bank_account: "Older rider payout. It's in the rider's balance; they withdraw it once they add a bank account.",
  company_add_bank_account: 'Waiting for the company to add its bank account (then approve it on the Companies page).',
};

type View = 'withdrawals' | 'company';

export default function Payouts({ onChange }: { onChange?: () => void } = {}) {
  const [view, setView] = useState<View>('withdrawals');

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-[1600px] mx-auto">
      <PageHeader icon={Send} title="Rider payouts" subtitle="Rider withdrawals and company payouts that need attention" gradient="from-indigo-500 to-blue-600" />

      <PayoutSetupCheck />

      <div className="inline-flex p-1 bg-gray-200/70 rounded-xl mb-4">
        {([['withdrawals', 'Rider withdrawals'], ['company', 'Company payouts']] as [View, string][]).map(([id, label]) => (
          <button key={id} onClick={() => setView(id)} className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${view === id ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600'}`}>
            {label}
          </button>
        ))}
      </div>

      {view === 'withdrawals' ? (
        <>
          <p className="text-sm text-gray-500 mb-4">
            Individual riders&apos; earnings go into their Riderr balance. Nothing is sent until they withdraw; then the whole balance goes in one Flutterwave transfer.
          </p>
          <RiderWithdrawals kind="earnings" initialStatus="unsure" onChange={onChange} />
        </>
      ) : (
        <CompanyPayouts onChange={onChange} />
      )}
    </div>
  );
}

function CompanyPayouts({ onChange }: { onChange?: () => void }) {
  const [status, setStatus] = useState<'failed' | 'processing'>('failed');
  const [payouts, setPayouts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [notice, setNotice] = useState<{ tone: 'green' | 'red'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<any | null>(null);

  const flash = (tone: 'green' | 'red', text: string) => { setNotice({ tone, text }); setTimeout(() => setNotice(null), 8000); };

  const fetchPayouts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getPayouts({ status, page });
      setPayouts(res.data?.payouts ?? []);
      setTotal(res.data?.pagination?.total ?? 0);
      setTotalPages(res.data?.pagination?.pages ?? 1);
    } catch (e: any) {
      flash('red', errorText(e));
    } finally {
      setLoading(false);
    }
  }, [status, page]);

  useEffect(() => { fetchPayouts(); }, [fetchPayouts]);
  useEffect(() => { setPage(1); }, [status]);

  const retry = async (p: any, confirmedNotSent = false) => {
    setBusyId(p.paymentId);
    try {
      const res = await api.retryPayout(p.paymentId, confirmedNotSent);
      // For an individual rider's job the server puts the money back in their balance instead of sending it.
      flash('green', res.data?.held
        ? `${money(p.amount)} put back in the rider's balance; they withdraw it from the app.`
        : `Payout of ${money(p.amount)} sent again`);
      setConfirmTarget(null);
      fetchPayouts();
      onChange?.();
    } catch (e) {
      const err = e as ApiError;
      if (err.code === 'PAYOUT_IN_PROGRESS') setConfirmTarget(p);
      else flash('red', err.body?.requiresAction ? `${err.message}: ${ACTION_TEXT[err.body.requiresAction] ?? humanize(err.body.requiresAction)}` : errorText(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      {notice && <div className="mb-4"><Notice tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</Notice></div>}

      <p className="text-sm text-gray-500 mb-4">Company riders&apos; earnings are paid to the company automatically. This list also holds older rider payouts from before withdrawals.</p>

      <Tabs tabs={[{ id: 'failed', label: 'Failed' }, { id: 'processing', label: 'Stuck in processing' }]} value={status} onChange={setStatus} />

      {status === 'processing' && (
        <div className="mb-4">
          <Notice tone="amber">
            These started but never finished (the server stopped mid-transfer). Before retrying one, check in the Flutterwave
            dashboard that no transfer went out, or it could be paid twice.
          </Notice>
        </div>
      )}

      {loading ? <LoadingBlock /> : payouts.length === 0 ? (
        <EmptyState icon={Send} text={status === 'failed' ? 'No failed company payouts' : 'No payouts stuck in processing'} />
      ) : (
        <>
          <div className="space-y-3">
            {payouts.map((p) => {
              const waiting = p.requiresAction && ACTION_TEXT[p.requiresAction];
              return (
                <Card key={p.paymentId} className="p-4 sm:p-5">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-lg font-bold tabular-nums">{money(p.amount)}</span>
                        <Badge status={p.status} />
                        <Badge tone="gray">{humanize(p.job?.type)} {String(p.job?.id ?? '').slice(-8)}</Badge>
                        <Badge tone={p.companyId ? 'violet' : 'blue'}>{p.companyId ? 'To company' : 'Older rider payout'}</Badge>
                      </div>
                      {p.error && <p className="text-sm text-red-700 flex items-start gap-1.5"><AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />{p.error}</p>}
                      {waiting && <p className="text-sm text-amber-700">{waiting}</p>}
                      {!p.companyId && <p className="text-xs text-gray-500">Retrying this puts the money back in the rider&apos;s balance for them to withdraw.</p>}
                      <p className="text-xs text-gray-500">
                        Started {fmtDateTime(p.startedAt)} · rider <span className="font-mono">{String(p.driverId ?? '').slice(-8)}</span>
                        {p.companyId && <> · company <span className="font-mono">{String(p.companyId).slice(-8)}</span></>}
                        {' '}· payment <span className="font-mono">{String(p.paymentId).slice(-8)}</span>
                      </p>
                    </div>
                    <button
                      onClick={() => (status === 'processing' ? setConfirmTarget(p) : retry(p))}
                      disabled={busyId === p.paymentId}
                      className={`${btnSecondary} !py-2 !text-blue-700`}
                    >
                      <RefreshCw className={`w-4 h-4 ${busyId === p.paymentId ? 'animate-spin' : ''}`} /> Retry
                    </button>
                  </div>
                </Card>
              );
            })}
          </div>
          <Pagination page={page} totalPages={totalPages} total={total} onChange={setPage} />
        </>
      )}

      {confirmTarget && (
        <Modal
          title="Confirm nothing was sent"
          size="sm"
          onClose={() => setConfirmTarget(null)}
          footer={
            <div className="flex gap-2">
              <button onClick={() => setConfirmTarget(null)} className={`${btnSecondary} flex-1`}>Cancel</button>
              <button onClick={() => retry(confirmTarget, true)} disabled={busyId === confirmTarget.paymentId} className={`${btnDanger} flex-1`}>
                {busyId === confirmTarget.paymentId ? 'Sending…' : 'Send again'}
              </button>
            </div>
          }
        >
          <div className="space-y-3 text-sm text-gray-700">
            <p>This payout of <b>{money(confirmTarget.amount)}</b> may already have left Flutterwave.</p>
            <p>Open the Flutterwave dashboard and confirm <b>no transfer</b> went out for it. Only then send it again; otherwise it&apos;s paid twice.</p>
          </div>
        </Modal>
      )}
    </>
  );
}
