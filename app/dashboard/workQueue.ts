import { api } from '@/lib/api';

// Things that need a person. Each entry is counted with a cheap `limit=1` request.
export type QueueKey = 'kyc' | 'refunds' | 'payouts' | 'withdrawalsUnsure' | 'commissions' | 'unassigned' | 'support' | 'withdrawals' | 'merchants' | 'merchantInvoicesOverdue';
export type QueueCounts = Partial<Record<QueueKey, number>>;

export const QUEUE: { key: QueueKey; label: (n: number) => string; page: string; action: string }[] = [
  { key: 'kyc', page: 'kyc', label: n => `rider${n === 1 ? '' : 's'} waiting for approval`, action: 'Review' },
  { key: 'merchants', page: 'partners', label: n => `merchant${n === 1 ? '' : 's'} waiting for approval`, action: 'Review' },
  { key: 'merchantInvoicesOverdue', page: 'partners:invoices', label: n => `overdue merchant invoice${n === 1 ? '' : 's'}`, action: 'Chase' },
  { key: 'refunds', page: 'refunds', label: n => `refund${n === 1 ? '' : 's'} to pay back`, action: 'Refund' },
  { key: 'withdrawalsUnsure', page: 'payouts', label: n => `rider withdrawal${n === 1 ? '' : 's'} to check in Flutterwave`, action: 'Resolve' },
  { key: 'payouts', page: 'payouts', label: n => `failed company payout${n === 1 ? '' : 's'}`, action: 'Retry' },
  { key: 'unassigned', page: 'deliveries', label: n => `deliver${n === 1 ? 'y' : 'ies'} with no rider`, action: 'Assign' },
  { key: 'support', page: 'support', label: n => `open support ticket${n === 1 ? '' : 's'}`, action: 'Reply' },
  { key: 'commissions', page: 'commissions', label: n => `rider${n === 1 ? '' : 's'} owing commission`, action: 'Chase' },
  { key: 'withdrawals', page: 'bonuses', label: n => `failed bonus withdrawal${n === 1 ? '' : 's'}`, action: 'Check' },
];

const totalOf = (res: any) => {
  const pg = res?.pagination ?? res?.data?.pagination;
  if (pg?.total != null) return Number(pg.total);
  const list = Array.isArray(res?.data) ? res.data : null;
  return list ? list.length : 0;
};

export async function fetchQueueCounts(): Promise<QueueCounts> {
  const calls: [QueueKey, Promise<any>][] = [
    ['kyc', api.getKycApplications({ status: 'pending_review', limit: 1 })],
    ['refunds', api.getRefunds({ status: 'pending', limit: 1 })],
    ['payouts', api.getPayouts({ status: 'failed', limit: 1 })],
    ['withdrawalsUnsure', api.getRiderWithdrawals({ status: 'unsure', kind: 'earnings', limit: 1 })],
    ['commissions', api.getCommissions({ limit: 1 })],
    ['unassigned', api.getDeliveries({ status: 'created', limit: 1 })],
    ['support', api.getSupportTickets({ status: 'open', limit: 1 })],
    ['withdrawals', api.getRiderWithdrawals({ status: 'failed', kind: 'bonus', limit: 1 })],
    ['merchants', api.getPartners({ status: 'pending_review', limit: 1 })],
    ['merchantInvoicesOverdue', api.getMerchantInvoices({ status: 'overdue', limit: 1 })],
  ];
  const results = await Promise.allSettled(calls.map(([, p]) => p));
  const out: QueueCounts = {};
  results.forEach((r, i) => { if (r.status === 'fulfilled') out[calls[i][0]] = totalOf(r.value); });
  return out;
}
