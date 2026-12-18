'use client';

import { useState } from 'react';
import { defaultPeriod, Period, PeriodFilter } from '@/components/PeriodFilter';
import { Badge, Button, Card, Empty, ErrorBox, Loading, PageHeader, Pagination, Select, Table, Td, Th } from '@/components/ui';
import { api, ApiError, Paged, session } from '@/lib/api';
import { fmtDateTime, fmtInt, fmtLiters } from '@/lib/format';
import { useApi } from '@/lib/hooks';

interface ShiftNozzle {
  nozzleId: string;
  label: string;
  product: string;
  start: number | null;
  end: number | null;
  startPhoto: string | null;
  endPhoto: string | null;
}
interface Shift {
  id: string;
  status: 'OPEN' | 'CLOSED' | 'REVIEWED';
  attendant: string;
  startedAt: string;
  endedAt: string | null;
  managerNote: string | null;
  transactionCount: number;
  nozzles: ShiftNozzle[];
  reconciliation: { productId: string; productName: string; pumpedLiters: number; loyaltyLiters: number; captureRate: number; overCaptured: boolean }[];
}

const STATUS = {
  OPEN: { label: 'En cours', tone: 'blue' as const },
  CLOSED: { label: 'À relire', tone: 'amber' as const },
  REVIEWED: { label: 'Validé', tone: 'green' as const },
};
const nf2 = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Ouvre la photo d'un compteur (protégée : elle demande la session du gérant). */
async function openPhoto(url: string) {
  const name = url.split('/').pop();
  const base = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/$/, '');
  const res = await fetch(`${base}/v1/admin/uploads/${name}`, { headers: { Authorization: `Bearer ${session.get()}` } });
  if (!res.ok) return alert('Photo introuvable.');
  window.open(URL.createObjectURL(await res.blob()), '_blank');
}

export default function ServicesPage() {
  const [period, setPeriod] = useState<Period>(defaultPeriod);
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi<Paged<Shift>>('/admin/shifts', { ...period, status: status || undefined, page });

  return (
    <>
      <PageHeader
        title="Services et compteurs"
        subtitle="À chaque fin de service, les litres sortis des pompes (index des compteurs) sont comparés aux litres enregistrés pour des clients."
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <PeriodFilter value={period} onChange={(p) => (setPeriod(p), setPage(1))} />
        <label htmlFor="st" className="sr-only">Statut</label>
        <Select id="st" value={status} onChange={(e) => (setStatus(e.target.value), setPage(1))} className="w-auto">
          <option value="">Tous les services</option>
          <option value="CLOSED">À relire</option>
          <option value="OPEN">En cours</option>
          <option value="REVIEWED">Validés</option>
        </Select>
      </div>
      {error && <ErrorBox message={error} />}
      {loading && !data && <Loading />}
      {data && data.items.length === 0 && (
        <Card>
          <Empty title="Aucun service sur la période" text="Les pompistes ouvrent leur service dans l’app en relevant les compteurs de leurs pompes." />
        </Card>
      )}
      <div className="flex flex-col gap-3">
        {data?.items.map((s) => <ShiftCard key={s.id} shift={s} onChange={reload} />)}
      </div>
      {data && data.items.length > 0 && <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} />}
    </>
  );
}

function ShiftCard({ shift: s, onChange }: { shift: Shift; onChange: () => void }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const gap = s.reconciliation.some((r) => r.overCaptured);
  const st = STATUS[s.status];

  const review = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.post(`/admin/shifts/${s.id}/review`, { note: note || undefined });
      onChange();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Validation impossible.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className={gap ? 'ring-2 ring-ola-red' : ''}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="flex flex-wrap items-center gap-2 font-bold">
            {s.attendant} <Badge tone={st.tone}>{st.label}</Badge> {gap && <Badge tone="red">Écart avec les compteurs</Badge>}
          </p>
          <p className="text-sm text-ola-muted">
            {fmtDateTime(s.startedAt)} → {s.endedAt ? fmtDateTime(s.endedAt) : 'en cours'} · {fmtInt(s.transactionCount)} passage(s) fidélité
          </p>
        </div>
      </div>

      {s.reconciliation.length > 0 && (
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {s.reconciliation.map((r) => (
            <div key={r.productId} className={`rounded-xl px-3 py-2 ${r.overCaptured ? 'bg-ola-red-soft' : 'bg-ola-ground'}`}>
              <p className="flex justify-between font-bold">
                {r.productName}
                <span className={r.overCaptured ? 'text-ola-red' : 'text-ola-brand'}>{r.overCaptured ? 'ÉCART' : `${Math.round(r.captureRate * 100)} % clients`}</span>
              </p>
              <p className="tabular text-sm">
                {fmtLiters(r.pumpedLiters)} sortis des pompes · <b className={r.overCaptured ? 'text-ola-red' : ''}>{fmtLiters(r.loyaltyLiters)}</b> pour des clients
              </p>
            </div>
          ))}
        </div>
      )}

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-bold text-ola-brand">Index relevés ({s.nozzles.length} pistolet(s))</summary>
        <Table minWidth={480}>
          <thead>
            <tr>
              <Th>Pistolet</Th>
              <Th right>Début</Th>
              <Th right>Fin</Th>
              <Th right>Litres</Th>
              <Th>Photos</Th>
            </tr>
          </thead>
          <tbody>
            {s.nozzles.map((n) => (
              <tr key={n.nozzleId}>
                <Td>{n.label}</Td>
                <Td right>{n.start !== null ? nf2.format(n.start) : '—'}</Td>
                <Td right>{n.end !== null ? nf2.format(n.end) : '—'}</Td>
                <Td right>{n.start !== null && n.end !== null ? fmtLiters(n.end - n.start) : '—'}</Td>
                <Td>
                  <span className="flex gap-2">
                    {n.startPhoto && <button className="font-bold text-ola-brand hover:underline" onClick={() => openPhoto(n.startPhoto!)}>début</button>}
                    {n.endPhoto && <button className="font-bold text-ola-brand hover:underline" onClick={() => openPhoto(n.endPhoto!)}>fin</button>}
                    {!n.startPhoto && !n.endPhoto && <span className="text-ola-muted">—</span>}
                  </span>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </details>

      {s.status === 'CLOSED' && (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1">
            <label htmlFor={`note-${s.id}`} className="text-sm font-semibold">Note (facultatif)</label>
            <input id={`note-${s.id}`} value={note} onChange={(e) => setNote(e.target.value)} placeholder={gap ? 'ex. Écart expliqué : passage saisi deux fois' : 'ex. Compteurs vérifiés'} className="h-10 w-full rounded-xl border-2 border-ola-line px-3 text-sm focus:border-ola-brand focus:outline-none" />
          </div>
          <Button busy={busy} onClick={review}>Valider le service</Button>
        </div>
      )}
      {s.managerNote && <p className="mt-2 text-sm text-ola-muted">Note du gérant : {s.managerNote}</p>}
      {error && <ErrorBox message={error} />}
    </Card>
  );
}
