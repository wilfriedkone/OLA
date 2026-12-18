'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Badge, Button, Card, Empty, ErrorBox, Loading, PageHeader, Pagination, Select, StatusBadge } from '@/components/ui';
import { api, Paged } from '@/lib/api';
import { fmtDateTime, fmtXof } from '@/lib/format';
import { useApi } from '@/lib/hooks';

interface Alert {
  id: string;
  createdAt: string;
  type: string;
  label: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  status: string;
  staff: string | null;
  customer: { id: string; name: string; phone: string } | null;
  transactionId: string | null;
  details: Record<string, unknown>;
}

const SEVERITY = {
  CRITICAL: { label: 'Critique', tone: 'red' as const, bar: 'bg-ola-red' },
  WARNING: { label: 'À vérifier', tone: 'amber' as const, bar: 'bg-ola-accent' },
  INFO: { label: 'Info', tone: 'blue' as const, bar: 'bg-ola-info' },
};

/** Phrase lisible à partir des détails techniques de l'alerte. */
function describe(a: Alert): string | null {
  const d = a.details ?? {};
  if (typeof d.amountXof === 'number') return `Somme saisie : ${fmtXof(d.amountXof)}.`;
  if (typeof d.rating === 'number') return `Note : ${d.rating}/5.`;
  if (d.lockedUntil) return 'Compte du client bloqué quelques minutes.';
  if (d.occurredAt && d.receivedAt) return `Saisi le ${fmtDateTime(String(d.occurredAt))}, reçu le ${fmtDateTime(String(d.receivedAt))}.`;
  return null;
}

export default function AlertesPage() {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi<Paged<Alert>>('/admin/alerts', { status: status || undefined, page });
  const [busy, setBusy] = useState<string | null>(null);

  const set = async (id: string, s: string) => {
    setBusy(id + s);
    await api.patch(`/admin/alerts/${id}`, { status: s }).catch(() => alert('Action impossible.'));
    setBusy(null);
    reload();
  };

  return (
    <>
      <PageHeader title="Alertes anti-fraude" subtitle="Ce que le système a détecté d’anormal. Vérifiez avec le pompiste ou le client, puis fermez l’alerte." />
      <div className="mb-4">
        <label htmlFor="st" className="sr-only">Statut</label>
        <Select id="st" value={status} onChange={(e) => (setStatus(e.target.value), setPage(1))} className="w-auto">
          <option value="">Ouvertes et vues</option>
          <option value="OPEN">Ouvertes</option>
          <option value="CLOSED">Fermées</option>
        </Select>
      </div>
      {error && <ErrorBox message={error} />}
      {loading && !data && <Loading />}
      {data && data.items.length === 0 && (
        <Card>
          <Empty title="Aucune alerte" text="Tout est normal pour le moment." />
        </Card>
      )}
      <div className="flex flex-col gap-3">
        {data?.items.map((a) => {
          const sev = SEVERITY[a.severity];
          const text = describe(a);
          return (
            <div key={a.id} className="flex overflow-hidden rounded-2xl bg-white">
              <span className={`w-1.5 shrink-0 ${sev.bar}`} aria-hidden />
              <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-bold">
                    {a.label} <Badge tone={sev.tone}>{sev.label}</Badge> <StatusBadge status={a.status} />
                  </p>
                  <p className="mt-1 text-sm text-ola-muted">
                    {fmtDateTime(a.createdAt)}
                    {a.staff && ` · pompiste : ${a.staff}`}
                    {a.customer && (
                      <>
                        {' · client : '}
                        <Link href={`/clients/fiche/?id=${a.customer.id}`} className="font-bold text-ola-brand hover:underline">{a.customer.name}</Link> ({a.customer.phone})
                      </>
                    )}
                  </p>
                  {text && <p className="mt-1 text-sm">{text}</p>}
                </div>
                {a.status !== 'CLOSED' && (
                  <div className="flex gap-2">
                    {a.status === 'OPEN' && <Button variant="ghost" busy={busy === a.id + 'ACKNOWLEDGED'} onClick={() => set(a.id, 'ACKNOWLEDGED')}>Vue</Button>}
                    <Button variant="secondary" busy={busy === a.id + 'CLOSED'} onClick={() => set(a.id, 'CLOSED')}>Fermer</Button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {data && data.items.length > 0 && <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} />}
    </>
  );
}
