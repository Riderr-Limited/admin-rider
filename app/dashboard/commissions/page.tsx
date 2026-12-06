'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { Coins, Eye, Phone } from 'lucide-react';
import { api } from '@/lib/api';
import PageHeader from '../PageHeader';
import Pagination from '../Pagination';
import { CommissionDetail } from '../CommissionDetail';
import { Badge, Card, EmptyState, LoadingBlock, Notice, iconBtn, fmtDateTime, money, humanize } from '../ui';

export default function Commissions({ onChange }: { onChange?: () => void } = {}) {
  const [riders, setRiders] = useState<any[]>([]);
  const [totalOwed, setTotalOwed] = useState(0);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [notice, setNotice] = useState<{ tone: 'green' | 'red'; text: string } | null>(null);
  const [selected, setSelected] = useState<any | null>(null);

  const flash = (tone: 'green' | 'red', text: string) => { setNotice({ tone, text }); setTimeout(() => setNotice(null), 6000); };

  const fetchList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getCommissions({ page });
      setRiders(res.data?.riders ?? []);
      setTotalOwed(res.data?.totalOwed ?? 0);
      setTotal(res.data?.pagination?.total ?? 0);
      setTotalPages(res.data?.pagination?.pages ?? 1);
    } catch (e: any) {
      flash('red', e.message);
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => { fetchList(); }, [fetchList]);

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-[1600px] mx-auto">
      <PageHeader icon={Coins} title="Commission owed" subtitle="Riderr's cut of cash jobs that riders still owe" gradient="from-rose-500 to-red-600" />

      {notice && <div className="mb-4"><Notice tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</Notice></div>}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 mb-5">
        <Card className="p-4 sm:p-5">
          <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Total owed</p>
          <p className="text-2xl font-bold tabular-nums mt-1">{money(totalOwed)}</p>
          <p className="text-xs text-gray-400">{total} rider{total === 1 ? '' : 's'}</p>
        </Card>
        <Card className="p-4 sm:p-5 text-sm text-gray-600">
          New debts now come only from older cash jobs, and from riders who kept more unused errand money than their fee.
          Owed amounts come out of a rider&apos;s next in-app payout automatically, and riders can pay in the app.
          Above the limit (₦5,000), a rider is taken offline until they pay it down. Use <b>Record payment</b> for money paid to Riderr outside the app.
        </Card>
      </div>

      {loading ? <LoadingBlock /> : riders.length === 0 ? <EmptyState icon={Coins} text="No rider owes commission" /> : (
        <>
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-left">
                  <tr>
                    {['Rider', 'Type', 'Owed', 'Last charged', ''].map(h => (
                      <th key={h} className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {riders.map((r) => (
                    <tr key={r.driverId} className="hover:bg-gray-50">
                      <td className="px-4 py-3">
                        <p className="font-medium text-gray-900">{r.name ?? 'Rider'}</p>
                        {r.phone && <a href={`tel:${r.phone}`} className="text-xs text-blue-600 inline-flex items-center gap-0.5"><Phone className="w-3 h-3" />{r.phone}</a>}
                      </td>
                      <td className="px-4 py-3 text-gray-700 whitespace-nowrap">{humanize(r.onboardingType)}{r.company ? ` · ${r.company?.name ?? r.company}` : ''}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="font-semibold tabular-nums">{money(r.owed)}</span>
                        {r.owed > 5000 && <Badge tone="red" className="ml-2">Over limit</Badge>}
                      </td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{fmtDateTime(r.lastChargedAt)}</td>
                      <td className="px-4 py-3 text-right">
                        <button onClick={() => setSelected(r)} className={iconBtn} title="Details"><Eye className="w-4 h-4 text-gray-600" /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <Pagination page={page} totalPages={totalPages} total={total} onChange={setPage} />
        </>
      )}

      {selected && (
        <CommissionDetail
          rider={selected}
          onClose={() => setSelected(null)}
          onSettled={(msg) => { flash('green', msg); fetchList(); onChange?.(); }}
        />
      )}
    </div>
  );
}

