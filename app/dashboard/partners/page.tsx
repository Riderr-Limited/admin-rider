'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Handshake, Wallet, AlertTriangle, ChevronRight, RefreshCw } from 'lucide-react';
import { api } from '@/lib/api';
import PageHeader from '../PageHeader';
import Pagination from '../Pagination';
import MerchantDetail, { MerchantStatus, nearLimit } from '../MerchantDetail';
import { Badge, Card, EmptyState, LoadingBlock, Notice, Tabs, FilterBar, SearchInput, money, fmtDate, fmtDateTime, errorText, useDebounced, btnSecondary } from '../ui';

type Status = 'pending_review' | 'active' | 'suspended' | 'rejected';
const STATUS_TABS: { id: Status; label: string }[] = [
  { id: 'pending_review', label: 'Pending review' },
  { id: 'active', label: 'Active' },
  { id: 'suspended', label: 'Suspended' },
  { id: 'rejected', label: 'Rejected' },
];

type View = 'merchants' | 'billing';

export default function Merchants({
  onOpenDeliveries,
  onChange,
}: {
  onOpenDeliveries?: (partner: { id: string; name: string }) => void;
  onChange?: () => void;
} = {}) {
  const [view, setView] = useState<View>('merchants');
  const [openId, setOpenId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const changed = () => { setRefreshKey((k) => k + 1); onChange?.(); };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-[1600px] mx-auto">
      <PageHeader icon={Handshake} title="Merchants" subtitle="Online shops sending deliveries through the Merchant API" gradient="from-cyan-500 to-blue-600" />

      <div className="inline-flex p-1 bg-gray-200/70 rounded-xl mb-4">
        {([['merchants', 'Merchants'], ['billing', 'Billing overview']] as [View, string][]).map(([id, label]) => (
          <button key={id} onClick={() => setView(id)} className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${view === id ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600'}`}>
            {label}
          </button>
        ))}
      </div>

      {view === 'merchants'
        ? <MerchantList onOpen={setOpenId} refreshKey={refreshKey} />
        : <BillingOverview onOpen={setOpenId} refreshKey={refreshKey} />}

      {openId && (
        <MerchantDetail
          partnerId={openId}
          onClose={() => setOpenId(null)}
          onChanged={changed}
          onOpenDeliveries={onOpenDeliveries && ((p) => { setOpenId(null); onOpenDeliveries(p); })}
        />
      )}
    </div>
  );
}

function MerchantList({ onOpen, refreshKey }: { onOpen: (id: string) => void; refreshKey: number }) {
  const [status, setStatus] = useState<Status>('pending_review');
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search);
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [pendingCount, setPendingCount] = useState<number | undefined>(undefined);

  const fetchRows = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getPartners({ status, search: debounced.trim(), page, limit: 20 });
      setRows(res.data ?? []);
      setPages(res.pagination?.pages ?? 1);
      setTotal(res.pagination?.total ?? 0);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [status, debounced, page]);

  useEffect(() => { fetchRows(); }, [fetchRows, refreshKey]);
  useEffect(() => { setPage(1); }, [status, debounced]);
  useEffect(() => {
    api.getPartners({ status: 'pending_review', limit: 1 }).then((r) => setPendingCount(r.pagination?.total ?? 0)).catch(() => {});
  }, [refreshKey]);

  return (
    <>
      <Tabs
        tabs={STATUS_TABS.map((t) => ({ ...t, count: t.id === 'pending_review' ? pendingCount : undefined }))}
        value={status}
        onChange={setStatus}
      />

      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder="Business name, contact name or email" />
      </FilterBar>

      {error && <div className="mb-4"><Notice tone="red">{error}</Notice></div>}

      {status === 'pending_review' && !loading && rows.length > 0 && (
        <p className="text-sm text-gray-500 mb-3">These merchants signed up and can use test mode. Approving one opens live mode so they can send real deliveries.</p>
      )}

      {loading ? <LoadingBlock /> : rows.length === 0 ? (
        <EmptyState icon={Handshake} text={debounced ? 'No merchants match your search' : `No ${STATUS_TABS.find((t) => t.id === status)?.label.toLowerCase()} merchants`} />
      ) : (
        <>
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-left text-xs text-gray-500 uppercase tracking-wide">
                  <tr>
                    <th className="px-4 py-3">Business</th>
                    <th className="px-4 py-3">Contact email</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Owes</th>
                    <th className="px-4 py-3">Signed up</th>
                    <th className="px-2 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {rows.map((p) => {
                    const owed = Number(p.owed ?? 0);
                    const close = nearLimit(owed, Number(p.creditLimit ?? 0));
                    return (
                      <tr key={p.id} onClick={() => onOpen(p.id)} className="hover:bg-gray-50 cursor-pointer">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-gray-900">{p.businessName}</p>
                          <p className="text-xs text-gray-500">{p.contactName}{p.keys?.test?.lastUsedAt ? ' · test mode used' : ''}</p>
                        </td>
                        <td className="px-4 py-3 text-gray-700 break-all">{p.contactEmail}</td>
                        <td className="px-4 py-3"><MerchantStatus status={p.status} /></td>
                        <td className={`px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap ${close ? 'text-red-700' : 'text-gray-900'}`}>
                          {close && <AlertTriangle className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />}{money(owed)}
                        </td>
                        <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{fmtDate(p.createdAt)}</td>
                        <td className="px-2 py-3 text-gray-400"><ChevronRight className="w-4 h-4" /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
          <Pagination page={page} totalPages={pages} total={total} onChange={setPage} />
        </>
      )}
    </>
  );
}

function BillingOverview({ onOpen, refreshKey }: { onOpen: (id: string) => void; refreshKey: number }) {
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getPartnerBillingSummary();
      setData(res.data ?? null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load, refreshKey]);

  const merchants: any[] = data?.merchants ?? [];
  const closeCount = merchants.filter((m) => nearLimit(Number(m.owed), Number(m.creditLimit))).length;

  return (
    <>
      {error && <div className="mb-4"><Notice tone="red">{error}</Notice></div>}
      {loading && !data ? <LoadingBlock /> : data && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
            <Card className="p-5">
              <div className="flex items-center gap-2 text-sm text-gray-500"><Wallet className="w-4 h-4" /> Merchants owe Riderr</div>
              <p className="text-3xl font-bold text-gray-900 tabular-nums mt-1">{money(data.totalOwed)}</p>
            </Card>
            <Card className="p-5">
              <p className="text-sm text-gray-500">Merchants owing</p>
              <p className="text-3xl font-bold text-gray-900 tabular-nums mt-1">{data.merchantsOwing ?? 0}</p>
            </Card>
            <Card className={`p-5 ${closeCount ? 'ring-1 ring-red-200 bg-red-50/40' : ''}`}>
              <p className="text-sm text-gray-500">Near their credit limit (80%+)</p>
              <p className={`text-3xl font-bold tabular-nums mt-1 ${closeCount ? 'text-red-700' : 'text-gray-900'}`}>{closeCount}</p>
            </Card>
          </div>

          <div className="flex items-center justify-between mb-2">
            <p className="text-sm text-gray-500">Most owed first. Merchants close to their limit will soon have new orders refused.</p>
            <button onClick={load} className={`${btnSecondary} !py-2`}><RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Refresh</button>
          </div>

          {merchants.length === 0 ? <EmptyState icon={Wallet} text="No merchant balances yet" /> : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 text-left text-xs text-gray-500 uppercase tracking-wide">
                    <tr>
                      <th className="px-4 py-3">Merchant</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Owes</th>
                      <th className="px-4 py-3 text-right">Credit limit</th>
                      <th className="px-4 py-3 w-40">Used</th>
                      <th className="px-4 py-3">Last entry</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {merchants.map((m) => {
                      const owed = Number(m.owed ?? 0);
                      const limit = Number(m.creditLimit ?? 0);
                      const close = nearLimit(owed, limit);
                      const pct = limit > 0 ? Math.min(100, Math.max(0, (owed / limit) * 100)) : null;
                      return (
                        <tr key={m.partnerId} onClick={() => onOpen(m.partnerId)} className={`cursor-pointer ${close ? 'bg-red-50/60 hover:bg-red-50' : 'hover:bg-gray-50'}`}>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-gray-900">{m.businessName}</p>
                            {m.contactEmail && <p className="text-xs text-gray-500">{m.contactEmail}</p>}
                          </td>
                          <td className="px-4 py-3"><MerchantStatus status={m.status} /></td>
                          <td className={`px-4 py-3 text-right font-semibold tabular-nums ${close ? 'text-red-700' : owed < 0 ? 'text-emerald-700' : 'text-gray-900'}`}>
                            {owed < 0 ? `${money(Math.abs(owed))} credit` : money(owed)}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-gray-700">{limit > 0 ? money(limit) : <span className="text-gray-400">No limit</span>}</td>
                          <td className="px-4 py-3">
                            {pct == null ? <span className="text-xs text-gray-400">—</span> : (
                              <div className="flex items-center gap-2">
                                <div className="flex-1 h-1.5 rounded-full bg-gray-200 overflow-hidden">
                                  <div className={`h-full rounded-full ${close ? 'bg-red-500' : 'bg-blue-500'}`} style={{ width: `${pct}%` }} />
                                </div>
                                <span className={`text-xs tabular-nums ${close ? 'text-red-700 font-semibold' : 'text-gray-500'}`}>{Math.round(pct)}%</span>
                              </div>
                            )}
                            {close && <Badge tone="red" className="mt-1">Near limit</Badge>}
                          </td>
                          <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{fmtDateTime(m.lastEntryAt)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}
    </>
  );
}
