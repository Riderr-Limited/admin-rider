'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, ShieldAlert, RefreshCw, ChevronDown, ChevronUp, Copy, Check } from 'lucide-react';
import { api } from '@/lib/api';
import { Badge, Card, Notice, money, fmtDateTime, humanize, errorText } from './ui';

const KEY_TYPE: Record<string, { tone: string; text: string }> = {
  live: { tone: 'green', text: 'Live key' },
  test: { tone: 'red', text: 'Test key (wrong for production)' },
  missing: { tone: 'red', text: 'No key set' },
};

function CopyIp({ ip }: { ip: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      onClick={() => { navigator.clipboard?.writeText(ip); setDone(true); setTimeout(() => setDone(false), 1500); }}
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-gray-100 hover:bg-gray-200 font-mono text-xs text-gray-800"
      title="Copy"
    >
      {ip} {done ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3 text-gray-400" />}
    </button>
  );
}

/** GET /admin/payouts/setup-check: tells you why rider withdrawals fail. No money moves. */
export default function PayoutSetupCheck() {
  const [data, setData] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);

  const run = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getPayoutSetupCheck();
      setData(res.data ?? null);
      if (res.data && res.data.ok === false) setOpen(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { run(); }, [run]);

  const fw = data?.flutterwave ?? {};
  const ok = data?.ok === true;
  const problems: string[] = data?.problems ?? [];
  const notes: string[] = data?.notes ?? [];
  const failures: any[] = data?.recentFailedWithdrawals ?? [];
  const waiting = data?.ridersWaitingToWithdraw;
  const transferIp = typeof fw.transferIp === 'string' ? fw.transferIp : null;
  const ipsSeen: string[] = Array.from(new Set([...(fw.transferIpsSeen ?? []), ...(transferIp ? [transferIp] : [])]));
  const key = KEY_TYPE[fw.keyType] ?? { tone: 'gray', text: humanize(fw.keyType) };
  const balanceShort = waiting && fw.ngnBalance && Number(fw.ngnBalance.available) < Number(waiting.total);

  return (
    <Card className={`p-4 sm:p-5 mb-4 ring-1 ${loading ? 'ring-gray-200' : error || !ok ? 'ring-red-300 bg-red-50/40' : 'ring-emerald-200 bg-emerald-50/30'}`}>
      <div className="flex items-start gap-3">
        {ok && !error ? <ShieldCheck className="w-6 h-6 text-emerald-600 flex-shrink-0" /> : <ShieldAlert className={`w-6 h-6 flex-shrink-0 ${loading ? 'text-gray-400' : 'text-red-600'}`} />}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="font-bold text-gray-900">Payout setup check</h3>
            {!loading && !error && <Badge tone={ok ? 'green' : 'red'}>{ok ? 'Withdrawals can be paid' : `${problems.length || 1} problem${problems.length > 1 ? 's' : ''}`}</Badge>}
          </div>
          <p className="text-sm text-gray-600 mt-0.5">
            {loading ? 'Checking Flutterwave…'
              : error ? `Couldn't run the check: ${error}`
              : ok ? 'The Flutterwave key works and the NGN balance can cover withdrawals.'
              : problems[0] ?? 'Withdrawals will fail until this is fixed.'}
          </p>
        </div>
        <div className="flex items-center gap-1 flex-shrink-0">
          <button onClick={run} disabled={loading} className="p-2 rounded-lg hover:bg-white/80 text-gray-600" title="Run the check again">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {data && (
            <button onClick={() => setOpen((v) => !v)} className="p-2 rounded-lg hover:bg-white/80 text-gray-600" title={open ? 'Hide details' : 'Show details'}>
              {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          )}
        </div>
      </div>

      {data && open && (
        <div className="mt-4 space-y-4 text-sm">
          {problems.length > 0 && (
            <div className="space-y-2">
              {problems.map((p, i) => <Notice key={i} tone="red">{p}</Notice>)}
            </div>
          )}
          {notes.length > 0 && (
            <div className="space-y-2">
              {notes.map((n, i) => <Notice key={i} tone="amber">{n}</Notice>)}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl bg-white ring-1 ring-gray-200 p-3">
              <p className="text-xs text-gray-500">Secret key</p>
              <div className="flex items-center gap-1.5 flex-wrap mt-1">
                <Badge tone={key.tone}>{key.text}</Badge>
                {fw.keyAccepted === true && <Badge tone="green">Accepted</Badge>}
                {fw.keyAccepted === false && <Badge tone="red">Rejected{fw.httpStatus ? ` (${fw.httpStatus})` : ''}</Badge>}
              </div>
              {fw.flutterwaveMessage && <p className="text-xs text-gray-500 mt-1.5">Flutterwave: &ldquo;{fw.flutterwaveMessage}&rdquo;</p>}
            </div>

            <div className="rounded-xl bg-white ring-1 ring-gray-200 p-3">
              <p className="text-xs text-gray-500">NGN payout balance</p>
              {fw.ngnBalance ? (
                <>
                  <p className={`text-lg font-bold tabular-nums ${balanceShort ? 'text-red-700' : 'text-gray-900'}`}>{money(fw.ngnBalance.available)}</p>
                  <p className="text-xs text-gray-500">available · ledger {money(fw.ngnBalance.ledger)}</p>
                </>
              ) : <p className="text-gray-500 mt-1">Couldn&apos;t be read</p>}
            </div>

            <div className="rounded-xl bg-white ring-1 ring-gray-200 p-3">
              <p className="text-xs text-gray-500">Riders waiting to withdraw</p>
              <p className="text-lg font-bold tabular-nums text-gray-900">{money(waiting?.total ?? 0)}</p>
              <p className="text-xs text-gray-500">{waiting?.jobs ?? 0} job{waiting?.jobs === 1 ? '' : 's'}{balanceShort ? ' · more than the balance' : ''}</p>
            </div>

            <div className="rounded-xl bg-white ring-1 ring-gray-200 p-3">
              <p className="text-xs text-gray-500">Transfers leave from</p>
              <div className="mt-1">
                <Badge tone={fw.fixedIpProxy ? 'green' : 'amber'}>{fw.fixedIpProxy ? 'Fixed IP (proxy)' : "Render's changing IPs"}</Badge>
              </div>
              {fw.transferIp?.error && <p className="text-xs text-red-700 mt-1.5">IP lookup failed: {String(fw.transferIp.error)}</p>}
            </div>
          </div>

          {ipsSeen.length > 0 && (
            <div className="rounded-xl bg-white ring-1 ring-gray-200 p-3">
              <p className="font-semibold text-gray-900">Whitelist these IPs in Flutterwave</p>
              <p className="text-xs text-gray-500 mb-2">Flutterwave → Settings → IP Whitelisting (IPv4). Transfers from any other address are refused.</p>
              <div className="flex flex-wrap gap-1.5">
                {ipsSeen.map((ip) => <CopyIp key={ip} ip={ip} />)}
              </div>
              {!fw.fixedIpProxy && (
                <p className="text-xs text-gray-500 mt-2">
                  Render can switch to other addresses at any time. To stop this, set <span className="font-mono">FLW_PROXY_URL</span> on Render to a static-IP proxy
                  (QuotaGuard Static, Fixie, or your own) and whitelist only the proxy&apos;s IP.
                </p>
              )}
            </div>
          )}

          {failures.length > 0 && (
            <div className="rounded-xl bg-white ring-1 ring-gray-200 p-3">
              <p className="font-semibold text-gray-900 mb-2">Recent failed withdrawals</p>
              <div className="divide-y divide-gray-100">
                {failures.map((f, i) => (
                  <div key={f.id ?? i} className="py-2 first:pt-0 last:pb-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold tabular-nums">{money(f.amount)}</span>
                      <Badge tone="gray">{f.kind === 'bonus' ? 'Bonus' : 'Earnings'}</Badge>
                      {f.failureCode && <Badge tone="red">{humanize(String(f.failureCode).replace(/^PAYOUT_/, ''))}</Badge>}
                      <span className="text-xs text-gray-500">{fmtDateTime(f.at)}</span>
                    </div>
                    {f.flutterwaveSaid && <p className="text-xs text-gray-600 mt-0.5">Flutterwave said: &ldquo;{f.flutterwaveSaid}&rdquo;</p>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
