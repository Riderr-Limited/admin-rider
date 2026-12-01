'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { Banknote } from 'lucide-react';
import { api } from '@/lib/api';
import { Badge, LoadingBlock, Modal, Section, MiniStat, Notice, Field, inputCls, btnSecondary, btnPrimary, money, humanize } from './ui';

// Commission owed by one rider, with a form to record payments made outside the app.
// Used from the Commissions and Riders pages.
export function CommissionDetail({ rider, onClose, onSettled }: { rider: { driverId: string; name?: string }; onClose: () => void; onSettled?: (msg: string) => void }) {
  const [data, setData] = useState<any | null>(null);
  const [error, setError] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api.getCommission(rider.driverId).then(r => setData(r.data)).catch(e => setError(e.message));
  }, [rider.driverId]);
  useEffect(() => { load(); }, [load]);

  const settle = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await api.settleCommission(rider.driverId, Number(amount), note.trim());
      const recorded = res.data?.recorded ?? Number(amount);
      setAmount('');
      setNote('');
      onSettled?.(recorded < Number(amount)
        ? `Recorded ${money(recorded)}; that's all ${rider.name ?? 'the rider'} owed`
        : `Recorded ${money(recorded)} from ${rider.name ?? 'rider'}`);
      if (res.data?.owed != null) setData(res.data); else load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const jobs: any[] = data?.openJobs ?? [];

  return (
    <Modal title={`Commission: ${rider.name ?? 'Rider'}`} subtitle={data?.overLimit && <Badge tone="red">Over limit, kept offline</Badge>} size="lg" onClose={onClose}>
      {error && <div className="mb-4"><Notice tone="red" onClose={() => setError('')}>{error}</Notice></div>}
      {!data ? <LoadingBlock /> : (
        <>
          <Section title="Summary">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <MiniStat label="Owed now" value={money(data.owed)} />
              <MiniStat label="Limit" value={money(data.limit)} />
              <MiniStat label="Charged in total" value={money(data.totalCharged)} />
              <MiniStat label="Taken from payouts" value={money(data.totalDeducted)} />
              <MiniStat label="Paid in app" value={money(data.totalPaidByRider)} />
              <MiniStat label="Recorded by admins" value={money(data.totalSettledManually)} />
            </div>
          </Section>

          {data.owed > 0 && (
            <Section title="Record a payment made outside the app">
              <div className="grid grid-cols-1 sm:grid-cols-[160px_1fr_auto] gap-3 items-end">
                <Field label="Amount (₦)">
                  <input type="number" min={1} max={data.owed} value={amount} onChange={e => setAmount(e.target.value)} placeholder={String(data.owed)} className={inputCls} />
                </Field>
                <Field label="Note *">
                  <input value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. Paid by bank transfer, ref 7781" className={inputCls} />
                </Field>
                <button onClick={settle} disabled={busy || !(Number(amount) > 0) || !note.trim()} className={btnPrimary}>
                  <Banknote className="w-4 h-4" /> {busy ? 'Saving…' : 'Record'}
                </button>
              </div>
              <p className="text-xs text-gray-400 mt-1.5">Capped at what the rider owes.</p>
            </Section>
          )}

          <Section title={`Unpaid jobs (${jobs.length})`}>
            {jobs.length === 0 ? <p className="text-sm text-gray-400">Nothing outstanding</p> : (
              <div className="overflow-x-auto -mx-1">
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-xs text-gray-500">
                    <th className="px-1 py-1.5">Job</th><th className="px-1 py-1.5 text-right">Fare</th><th className="px-1 py-1.5 text-right">Commission</th><th className="px-1 py-1.5 text-right">Recovered</th><th className="px-1 py-1.5">Status</th>
                  </tr></thead>
                  <tbody className="divide-y divide-gray-100">
                    {jobs.map((j) => (
                      <tr key={j.paymentId}>
                        <td className="px-1 py-1.5">{humanize(j.job?.type)} <span className="font-mono text-xs text-gray-500">{String(j.job?.id ?? '').slice(-8)}</span></td>
                        <td className="px-1 py-1.5 text-right tabular-nums">{money(j.fare)}</td>
                        <td className="px-1 py-1.5 text-right tabular-nums">{money(j.commission)}</td>
                        <td className="px-1 py-1.5 text-right tabular-nums">{money(j.recovered)}</td>
                        <td className="px-1 py-1.5"><Badge status={j.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>
          <div className="mt-5"><button onClick={onClose} className={btnSecondary}>Close</button></div>
        </>
      )}
    </Modal>
  );
}
