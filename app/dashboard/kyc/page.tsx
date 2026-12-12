'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { ShieldCheck, Eye, CheckCircle, XCircle, RotateCcw, UserCheck, AlertTriangle, Phone } from 'lucide-react';
import { api } from '@/lib/api';
import { AuthDocument } from '../AuthDocument';
import PageHeader from '../PageHeader';
import Pagination from '../Pagination';
import {
  Badge, Card, EmptyState, LoadingBlock, Modal, InfoGrid, Section, Notice, ReasonModal, Tabs,
  btnSecondary, btnSuccess, btnDanger, fmtDate, fmtDateTime, humanize,
} from '../ui';

const STATUSES = [
  { id: 'pending_review', label: 'Waiting for review' },
  { id: 'in_progress', label: 'In progress' },
  { id: 'approved', label: 'Approved' },
  { id: 'rejected', label: 'Rejected' },
  { id: 'not_started', label: 'Not started' },
  { id: 'all', label: 'All' },
];

const pct = (v: unknown) => (typeof v === 'number' ? `${Math.round(v * 100)}%` : '—');
const nimcName = (n: any) => [n?.firstName, n?.middleName, n?.lastName].filter(Boolean).join(' ') || '—';

type Check = 'nin' | 'face' | 'vehicle';
const CHECK_LABEL: Record<Check, string> = { nin: 'NIN', face: 'Selfie', vehicle: 'Vehicle documents' };


// Guarantors were removed from KYC. Older applications can still carry a guarantor step as their
// status (e.g. "guarantors_pending") or in their history; never show it.
const isGuarantorValue = (v?: string) => /guarantor/i.test(v ?? '');
const kycStatus = (s?: string) => (isGuarantorValue(s) ? 'in_progress' : s);

type Action =
  | { kind: 'check'; check: Check; status: 'passed' | 'failed' }
  | { kind: 'approve' } | { kind: 'reject' } | { kind: 'reopen' };

export default function Kyc({ onChange }: { onChange?: () => void } = {}) {
  const [status, setStatus] = useState('pending_review');
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [notice, setNotice] = useState<{ tone: 'green' | 'red'; text: string } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const flash = (tone: 'green' | 'red', text: string) => { setNotice({ tone, text }); setTimeout(() => setNotice(null), 5000); };

  const fetchList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getKycApplications({ status, page, limit: 20 });
      setItems(res.data?.items ?? []);
      setTotal(res.data?.pagination?.total ?? 0);
      setTotalPages(res.data?.pagination?.pages ?? 1);
    } catch (e: any) {
      flash('red', e.message);
    } finally {
      setLoading(false);
    }
  }, [status, page]);

  useEffect(() => { fetchList(); }, [fetchList]);
  useEffect(() => { setPage(1); }, [status]);

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-[1600px] mx-auto">
      <PageHeader
        icon={ShieldCheck}
        title="Rider verification"
        subtitle="Review NIN, selfie and vehicle documents for individual riders"
        gradient="from-teal-500 to-emerald-600"
      />

      {notice && <div className="mb-4"><Notice tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</Notice></div>}

      <Tabs tabs={STATUSES} value={status} onChange={setStatus} />

      {loading ? <LoadingBlock /> : items.length === 0 ? (
        <EmptyState icon={ShieldCheck} text={status === 'pending_review' ? 'No riders are waiting for review' : 'No applications in this state'} />
      ) : (
        <>
          <div className="space-y-3">
            {items.map((a) => (
              <Card key={a._id} className="p-4 sm:p-5">
                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-semibold text-gray-900">{a.userId?.name ?? 'Unnamed rider'}</p>
                      <Badge status={kycStatus(a.kyc?.status)} />
                    </div>
                    <p className="text-xs text-gray-500 truncate">
                      {[a.userId?.phone, a.userId?.email].filter(Boolean).join(' · ')} · {humanize(a.vehicleType)} {a.plateNumber ?? ''}
                    </p>
                    <div className="flex flex-wrap gap-1.5 mt-2 text-xs">
                      <CheckChip label="NIN" status={a.kyc?.nin?.status} />
                      <CheckChip label="Selfie" status={a.kyc?.face?.status} />
                      {a.kyc?.vehicle?.status && <CheckChip label="Vehicle" status={a.kyc.vehicle.status} />}
                      {a.kyc?.vehicle?.plate?.status && <PlateChip status={a.kyc.vehicle.plate.status} />}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 sm:flex-col sm:items-end">
                    <span className="text-xs text-gray-500">{a.kyc?.submittedAt ? `Submitted ${fmtDateTime(a.kyc.submittedAt)}` : `Joined ${fmtDate(a.createdAt)}`}</span>
                    <button onClick={() => setOpenId(a._id)} className={`${btnSecondary} !py-2 !text-blue-700`}><Eye className="w-4 h-4" /> Review</button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
          <Pagination page={page} totalPages={totalPages} total={total} onChange={setPage} />
        </>
      )}

      {openId && (
        <KycReview
          driverId={openId}
          onClose={() => setOpenId(null)}
          onDone={(text) => { flash('green', text); fetchList(); onChange?.(); }}
        />
      )}
    </div>
  );
}

// Plate looked up on the national register (through Prembly). It never approves anything by itself.
const PLATE_ATTENTION = ['mismatch', 'not_found'];
function PlateChip({ status }: { status: string }) {
  if (PLATE_ATTENTION.includes(status)) return <Badge tone="amber">Plate: {status === 'not_found' ? 'not on register' : 'register differs'}</Badge>;
  if (status === 'unavailable') return <Badge tone="gray">Plate: register unavailable</Badge>;
  if (['verified', 'match', 'matched', 'found', 'passed'].includes(status)) return <Badge tone="green">Plate on register</Badge>;
  return <Badge tone="gray">Plate: {humanize(status)}</Badge>;
}

function PlateRegister({ data }: { data: any }) {
  const plate = data.plate ?? data.vehicle?.plate;
  if (!plate) return null;
  // The last check was for a different plate than the one saved: it says nothing about the saved plate.
  if (data.plateCheckedIsSaved === false) {
    return <Notice tone="blue">The last register check was for a different plate ({plate.plateNumber ?? 'unknown'}) than the one saved, so it says nothing about the saved plate. Check the papers as usual.</Notice>;
  }
  if (data.plateVerified) {
    return <Notice tone="green">Plate {plate.plateNumber} matches the national register.</Notice>;
  }
  if (plate.status === 'unavailable') {
    return <Notice tone="blue">The national register couldn&apos;t be checked. Check the papers as usual.</Notice>;
  }
  if (data.plateNeedsAttention || PLATE_ATTENTION.includes(plate.status)) {
    const det = data.vehicle?.details ?? {};
    return (
      <Notice tone="amber">
        <p className="font-semibold">
          {plate.status === 'not_found' ? `Plate ${plate.plateNumber} wasn't found on the national register.` : `The national register doesn't match what the rider entered for ${plate.plateNumber}.`}
          {' '}Look closely at the papers.
        </p>
        {plate.status === 'mismatch' && (
          <ul className="mt-1.5 space-y-0.5 text-xs">
            <li>Make: register says <b>{plate.vehicleName ?? '—'}</b>, rider entered <b>{[det.vehicleMake, det.vehicleModel].filter(Boolean).join(' ') || '—'}</b>{plate.matches?.make === false ? ' (differs)' : ''}</li>
            <li>Colour: register says <b>{plate.vehicleColor ?? '—'}</b>, rider entered <b>{det.vehicleColor ?? '—'}</b>{plate.matches?.color === false ? ' (differs)' : ''}</li>
          </ul>
        )}
        {plate.checkedAt && <p className="text-xs mt-1 opacity-80">Checked {fmtDateTime(plate.checkedAt)}</p>}
      </Notice>
    );
  }
  return null;
}

function CheckChip({ label, status }: { label: string; status?: string }) {
  return <Badge status={status ?? 'not_started'}>{label}: {humanize(status ?? 'not_started')}</Badge>;
}

function KycReview({ driverId, onClose, onDone }: { driverId: string; onClose: () => void; onDone: (msg: string) => void }) {
  const [data, setData] = useState<any | null>(null);
  const [error, setError] = useState('');
  const [selfie, setSelfie] = useState<string | null>(null);
  const [selfieError, setSelfieError] = useState(false);
  const [action, setAction] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.getKyc(driverId);
      setData(res.data);
    } catch (e: any) { setError(e.message); }
  }, [driverId]);

  useEffect(() => { load(); }, [load]);

  // The selfie needs the auth header, so it can't go straight into <img src>.
  useEffect(() => {
    let url: string | null = null;
    api.getKycSelfie(driverId)
      .then(blob => { url = URL.createObjectURL(blob); setSelfie(url); })
      .catch(() => setSelfieError(true));
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [driverId]);

  const run = async (fn: () => Promise<any>, msg: string) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      setAction(null);
      onDone(msg);
      await load();
    } catch (e: any) {
      setError(e.message);
      setAction(null);
    } finally {
      setBusy(false);
    }
  };

  if (!data) {
    return (
      <Modal title="Loading…" onClose={onClose} size="lg">
        {error ? <Notice tone="red">{error}</Notice> : <LoadingBlock />}
      </Modal>
    );
  }

  const d = data.driver ?? {};
  const k = data.kyc ?? {};
  // Guarantors are no longer part of KYC; hide leftover guarantor entries from older applications.
  const history: any[] = (k.history ?? []).filter((h: any) => !isGuarantorValue(h.action));
  const name = d.user?.name ?? 'Rider';
  const vehicle = data.vehicle;
  const vehicleDocs: any[] = vehicle?.documents ?? [];
  const vehicleMissing: string[] = vehicle?.missing ?? [];
  // Approval needs NIN and selfie passed, and the vehicle documents uploaded and not rejected.
  const vehicleReady = !vehicle || (vehicleMissing.length === 0 && !['rejected', 'failed'].includes(vehicle.status));
  const allPassed = k.nin?.status === 'passed' && k.face?.status === 'passed' && vehicleReady;
  const blockers = [
    k.nin?.status !== 'passed' && 'NIN check passed',
    k.face?.status !== 'passed' && 'selfie check passed',
    !vehicleReady && (vehicleMissing.length ? `vehicle documents uploaded (missing: ${vehicleMissing.map(humanize).join(', ')})` : 'vehicle documents re-uploaded'),
  ].filter(Boolean) as string[];
  const decided = k.status === 'approved' || k.status === 'rejected';
  const canReopen = k.status === 'rejected' || [k.nin?.status, k.face?.status].includes('locked') || [k.nin?.status, k.face?.status].includes('failed');

  const checkButtons = (check: Check, current?: string) => !decided && (
    <div className="flex gap-1.5">
      {current !== 'passed' && <button onClick={() => setAction({ kind: 'check', check, status: 'passed' })} className={`${btnSecondary} !py-1 !px-2.5 !text-xs !text-emerald-700`}><CheckCircle className="w-3.5 h-3.5" /> Pass</button>}
      {current !== 'failed' && <button onClick={() => setAction({ kind: 'check', check, status: 'failed' })} className={`${btnSecondary} !py-1 !px-2.5 !text-xs !text-red-600`}><XCircle className="w-3.5 h-3.5" /> Fail</button>}
    </div>
  );

  return (
    <Modal
      title={name}
      subtitle={<span className="flex flex-wrap gap-1.5 mt-1"><Badge status={kycStatus(k.status)} /><Badge tone="gray">{humanize(d.vehicleType)} {d.plateNumber ?? ''}</Badge></span>}
      size="xl"
      onClose={onClose}
      footer={
        <div className="flex flex-col sm:flex-row gap-2">
          {canReopen && <button onClick={() => setAction({ kind: 'reopen' })} disabled={busy} className={btnSecondary}><RotateCcw className="w-4 h-4" /> Let rider try again</button>}
          {!decided && (
            <>
              <button onClick={() => setAction({ kind: 'reject' })} disabled={busy} className={`${btnDanger} sm:ml-auto`}><XCircle className="w-4 h-4" /> Reject</button>
              <button
                onClick={() => setAction({ kind: 'approve' })}
                disabled={busy || !allPassed}
                title={allPassed ? undefined : `Still needed: ${blockers.join('; ')}`}
                className={btnSuccess}
              ><UserCheck className="w-4 h-4" /> Approve rider</button>
            </>
          )}
        </div>
      }
    >
      {error && <div className="mb-4"><Notice tone="red" onClose={() => setError('')}>{error}</Notice></div>}
      {!decided && !allPassed && (
        <div className="mb-4"><Notice tone="amber">Approval unlocks once these are done: {blockers.join('; ')}.</Notice></div>
      )}

      <Section title="Rider">
        <InfoGrid items={[
          ['Account name', <b key="n">{name}</b>],
          ['Phone', d.user?.phone ? <a key="p" href={`tel:${d.user.phone}`} className="text-blue-600 inline-flex items-center gap-1"><Phone className="w-3 h-3" />{d.user.phone}</a> : '—'],
          ['Email', d.user?.email ?? '—'],
          ['Vehicle', `${humanize(d.vehicleType)} · ${d.vehicleColor ?? ''} · ${d.plateNumber ?? '—'}`],
          ['Signed up', fmtDate(d.createdAt)],
          ['Submitted for review', fmtDateTime(k.submittedAt)],
        ]} />
      </Section>

      <Section title="NIN check" action={<div className="flex items-center gap-2"><Badge status={k.nin?.status} />{checkButtons('nin', k.nin?.status)}</div>}>
        <InfoGrid items={[
          ['Name held by NIMC', <b key="nimc">{nimcName(k.nin?.providerName)}</b>],
          ['Name on account', name],
          ['Name match score', pct(k.nin?.nameMatchScore)],
          ['NIN', k.nin?.last4 ? `•••• ${k.nin.last4}` : '—'],
          ['Date of birth (NIMC)', k.nin?.dateOfBirth ?? '—'],
          ['Attempts', k.nin?.attempts ?? 0],
          ...(k.nin?.failureReason ? [['Failure reason', k.nin.failureReason] as [string, string]] : []),
        ]} />
      </Section>

      <Section title="Selfie check" action={<div className="flex items-center gap-2"><Badge status={k.face?.status} />{checkButtons('face', k.face?.status)}</div>}>
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="w-40 h-40 rounded-2xl bg-gray-100 ring-1 ring-gray-200 overflow-hidden flex items-center justify-center flex-shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {selfie ? <img src={selfie} alt={`Selfie of ${name}`} className="w-full h-full object-cover" /> : (
              <span className="text-xs text-gray-400 px-3 text-center">{selfieError ? 'No selfie available' : 'Loading selfie…'}</span>
            )}
          </div>
          <div className="flex-1">
            <InfoGrid items={[
              ['Liveness score', pct(k.face?.livenessScore)],
              ['Face match score', pct(k.face?.matchScore)],
              ['Attempts', k.face?.attempts ?? 0],
              ['Note', k.face?.failureReason ?? '—'],
            ]} />
          </div>
        </div>
      </Section>

      {vehicle && (
        <Section title="Vehicle documents" action={<div className="flex items-center gap-2"><Badge status={vehicle.status} />{checkButtons('vehicle', vehicle.status)}</div>}>
          <InfoGrid items={[
            ['Plate number', <b key="pl" className="font-mono">{vehicle.details?.plateNumber ?? d.plateNumber ?? '—'}</b>],
            ['Vehicle', [humanize(vehicle.details?.vehicleType ?? d.vehicleType), vehicle.details?.vehicleColor].filter(Boolean).join(' · ') || '—'],
            ['Make / model', [vehicle.details?.vehicleMake, vehicle.details?.vehicleModel, vehicle.details?.vehicleYear].filter(Boolean).join(' ') || '—'],
            ['Required', (vehicle.required ?? []).map(humanize).join(', ') || '—'],
          ]} />
          <div className="mt-3"><PlateRegister data={data} /></div>
          {vehicleMissing.length > 0 && (
            <p className="text-sm text-amber-700 mt-3 flex items-start gap-1.5"><AlertTriangle className="w-4 h-4 mt-0.5" />Not uploaded yet: {vehicleMissing.map(humanize).join(', ')}</p>
          )}
          {vehicleDocs.length > 0 && (
            <>
              <p className="text-xs text-gray-500 mt-4 mb-2">Check the plate in the photo and on the papers matches <b>{vehicle.details?.plateNumber ?? d.plateNumber}</b>, and the vehicle matches the type and colour.</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {vehicleDocs.map((doc, i) => (
                  <AuthDocument
                    key={doc.url ?? i}
                    url={doc.url}
                    title={humanize(doc.type)}
                    badge={doc.verified ? <Badge tone="green">Verified</Badge> : undefined}
                  />
                ))}
              </div>
            </>
          )}
        </Section>
      )}

      <Section title="History">
        {history.length === 0 ? <p className="text-sm text-gray-400">No activity yet</p> : (
          <ul className="text-sm divide-y divide-gray-100 -my-1">
            {[...history].reverse().map((h, i) => (
              <li key={i} className="py-1.5 flex justify-between gap-3">
                <span>{humanize(h.action)}{h.note ? <span className="text-gray-500"> — {h.note}</span> : null}</span>
                <span className="text-xs text-gray-500 flex-shrink-0">{fmtDateTime(h.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {action?.kind === 'check' && (
        <ReasonModal
          title={`Mark ${CHECK_LABEL[action.check].toLowerCase()} as ${action.status}`}
          description={action.check === 'vehicle'
            ? (action.status === 'failed'
              ? 'The rider is sent back to re-upload their vehicle documents and is shown your note, so say what to fix.'
              : 'Marks the vehicle documents verified.')
            : "This settles or overrules the automatic check. The note is saved to the rider's history."}
          label="Note"
          placeholder={
            action.check === 'vehicle'
              ? (action.status === 'passed' ? 'e.g. Plate matches photo and registration' : 'e.g. Plate is not visible in the photo, please retake it')
              : action.status === 'passed' ? 'e.g. Name matches NIMC record apart from spelling' : 'e.g. Selfie does not match the NIN photo'
          }
          confirmLabel={action.status === 'passed' ? 'Mark passed' : 'Mark failed'}
          tone={action.status === 'passed' ? 'success' : 'danger'}
          loading={busy}
          onClose={() => setAction(null)}
          onConfirm={(note) => run(() => api.decideKycCheck(driverId, action.check, action.status, note), `${CHECK_LABEL[action.check]} marked ${action.status}`)}
        />
      )}
      {action?.kind === 'approve' && (
        <ReasonModal
          title={`Approve ${name}`}
          description="Also marks the vehicle documents verified. The rider is notified, adds a bank account, then can start taking jobs."
          label="Note"
          required={false}
          confirmLabel="Approve rider"
          tone="success"
          loading={busy}
          onClose={() => setAction(null)}
          onConfirm={(note) => run(() => api.approveKyc(driverId, note || undefined), `${name} approved`)}
        />
      )}
      {action?.kind === 'reject' && (
        <ReasonModal
          title={`Reject ${name}`}
          description="The rider is taken offline and told your reason."
          placeholder="e.g. Selfie does not match the NIN record"
          confirmLabel="Reject rider"
          loading={busy}
          onClose={() => setAction(null)}
          onConfirm={(reason) => run(() => api.rejectKyc(driverId, reason), `${name} rejected`)}
        />
      )}
      {action?.kind === 'reopen' && (
        <ReasonModal
          title={`Let ${name} try again`}
          description="Reopens verification for a rejected rider, or one who ran out of attempts."
          label="Note"
          placeholder="e.g. Rider sent a clearer photo by email"
          confirmLabel="Reopen verification"
          tone="primary"
          loading={busy}
          onClose={() => setAction(null)}
          onConfirm={(note) => run(() => api.reopenKyc(driverId, note), 'Verification reopened')}
        />
      )}
    </Modal>
  );
}
