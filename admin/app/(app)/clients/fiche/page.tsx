'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Badge, Button, Card, Empty, ErrorBox, Loading, PageHeader, StatusBadge, Stars, Table, Td, Th } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { fmtDate, fmtDateTime, fmtInt, fmtLiters, fmtXof, LEDGER_LABELS, TAG_LABELS, VEHICLE_LABELS } from '@/lib/format';
import { useApi } from '@/lib/hooks';

interface CustomerDetail {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  status: string;
  pointsBalance: number;
  tier: { current: string | null; windowPoints: number; next: string | null; pointsToNext: number | null };
  visits: number;
  vehicles: { type: string; plate: string | null }[];
  signupChannel: string;
  registeredBy: string | null;
  hasSmartphone: boolean;
  phoneVerified: boolean;
  marketingConsent: boolean;
  pinLocked: boolean;
  createdAt: string;
  transactions: { id: string; occurredAt: string; product: string; amountXof: number; liters: number | null; pointsAwarded: number; attendant: string; status: string }[];
  ledger: { id: string; type: string; delta: number; balanceAfter: number; reason: string | null; createdAt: string }[];
  reviews: { id: string; rating: number; tags: string[]; comment: string | null; attendant: string | null; status: string; createdAt: string }[];
}

function Fiche() {
  const id = useSearchParams().get('id');
  const { data: c, error, loading, reload } = useApi<CustomerDetail>(id ? `/admin/customers/${id}` : null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const toggleBlock = async () => {
    if (!c) return;
    const blocking = c.status === 'ACTIVE';
    if (blocking && !window.confirm(`Bloquer ${c.name} ? Plus aucun passage ni cadeau ne sera possible.`)) return;
    setBusy(true);
    setActionError(null);
    try {
      await api.patch(`/admin/customers/${c.id}/status`, { status: blocking ? 'BLOCKED' : 'ACTIVE' });
      reload();
    } catch (e) {
      setActionError(e instanceof ApiError ? e.message : 'Action impossible.');
    } finally {
      setBusy(false);
    }
  };

  if (!id) return <ErrorBox message="Client non précisé." />;
  return (
    <>
      <p className="mb-2 text-sm">
        <Link href="/clients/" className="font-bold text-ola-green hover:underline">
          ← Clients
        </Link>
      </p>
      {error && <ErrorBox message={error} />}
      {loading && !c && <Loading />}
      {c && (
        <>
          <PageHeader
            title={c.name}
            subtitle={
              <>
                {c.phone} · inscrit le {fmtDate(c.createdAt)} {c.signupChannel === 'CUSTOMER_APP' ? 'depuis l’app' : `à la pompe${c.registeredBy ? ` par ${c.registeredBy}` : ''}`}
              </>
            }
            actions={
              <Button variant={c.status === 'ACTIVE' ? 'danger' : 'primary'} busy={busy} onClick={toggleBlock}>
                {c.status === 'ACTIVE' ? 'Bloquer le client' : 'Débloquer le client'}
              </Button>
            }
          />
          {actionError && <ErrorBox message={actionError} />}
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-2xl bg-ola-green p-4 text-white">
              <p className="text-sm text-[#CFE3DB]">Solde</p>
              <p className="tabular text-[28px] font-extrabold">{fmtInt(c.pointsBalance)} pts</p>
            </div>
            <div className="rounded-2xl bg-white p-4">
              <p className="text-sm text-ola-muted">Niveau</p>
              <p className="text-[22px] font-extrabold">{c.tier.current ?? '—'}</p>
              <p className="text-xs text-ola-muted">{c.tier.next ? `${c.tier.pointsToNext} pts pour ${c.tier.next}` : 'Niveau maximum'}</p>
            </div>
            <div className="rounded-2xl bg-white p-4">
              <p className="text-sm text-ola-muted">Visites comptées</p>
              <p className="tabular text-[28px] font-extrabold">{fmtInt(c.visits)}</p>
            </div>
            <div className="flex flex-col gap-1 rounded-2xl bg-white p-4 text-sm">
              <span>
                <StatusBadge status={c.status} /> {c.pinLocked && <Badge tone="red">Code bloqué</Badge>}
              </span>
              <span>{c.vehicles.map((v) => VEHICLE_LABELS[v.type] + (v.plate ? ` (${v.plate})` : '')).join(', ') || 'Véhicule non renseigné'}</span>
              <span className="text-ola-muted">{c.hasSmartphone ? 'Utilise l’app' : 'Sans app (SMS)'}</span>
              <span className="text-ola-muted">{c.marketingConsent ? 'Accepte les offres' : 'Refuse les offres'}</span>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Card title="Derniers passages">
              {c.transactions.length === 0 ? (
                <Empty title="Aucun passage" />
              ) : (
                <Table>
                  <thead>
                    <tr>
                      <Th>Date</Th>
                      <Th>Produit</Th>
                      <Th right>Somme</Th>
                      <Th right>Points</Th>
                      <Th>Statut</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {c.transactions.map((t) => (
                      <tr key={t.id}>
                        <Td className="whitespace-nowrap">{fmtDateTime(t.occurredAt)}</Td>
                        <Td>
                          {t.product}
                          <div className="text-xs text-ola-muted">
                            {t.liters !== null ? `${fmtLiters(t.liters)} · ` : ''}
                            {t.attendant}
                          </div>
                        </Td>
                        <Td right>{fmtXof(t.amountXof)}</Td>
                        <Td right>{t.pointsAwarded}</Td>
                        <Td>
                          <StatusBadge status={t.status} />
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              )}
            </Card>
            <Card title="Mouvements de points">
              {c.ledger.length === 0 ? (
                <Empty title="Aucun mouvement" />
              ) : (
                <ul className="divide-y divide-ola-ground text-sm">
                  {c.ledger.map((e) => (
                    <li key={e.id} className="flex items-baseline justify-between gap-3 py-2">
                      <span>
                        <b>{LEDGER_LABELS[e.type] ?? e.type}</b>
                        {e.reason && <span className="text-ola-muted"> · {e.reason}</span>}
                        <div className="text-xs text-ola-muted">{fmtDateTime(e.createdAt)}</div>
                      </span>
                      <span className="tabular text-right">
                        <b className={e.delta < 0 ? 'text-ola-red' : 'text-ola-green'}>
                          {e.delta > 0 ? '+' : ''}
                          {e.delta}
                        </b>
                        <div className="text-xs text-ola-muted">solde {fmtInt(e.balanceAfter)}</div>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card title="Avis du client" className="xl:col-span-2">
              {c.reviews.length === 0 ? (
                <Empty title="Aucun avis" />
              ) : (
                <ul className="divide-y divide-ola-ground text-sm">
                  {c.reviews.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5">
                      <span>
                        <Stars rating={r.rating} /> <span className="text-ola-muted">sur {r.attendant ?? 'la station'} · {fmtDate(r.createdAt)}</span>
                        {r.comment && <p className="mt-1">« {r.comment} »</p>}
                        {r.tags.length > 0 && <p className="mt-1 text-xs text-ola-muted">{r.tags.map((t) => TAG_LABELS[t] ?? t).join(', ')}</p>}
                      </span>
                      <StatusBadge status={r.status} />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}
    </>
  );
}

export default function FichePage() {
  return (
    <Suspense fallback={<Loading />}>
      <Fiche />
    </Suspense>
  );
}
