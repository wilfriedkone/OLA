'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Button, Card, Empty, ErrorBox, Loading, PageHeader, Pagination, Select, StatusBadge, Stars, Textarea } from '@/components/ui';
import { api, ApiError, Paged } from '@/lib/api';
import { fmtDateTime, fmtXof, TAG_LABELS } from '@/lib/format';
import { useApi } from '@/lib/hooks';

interface Review {
  id: string;
  createdAt: string;
  rating: number;
  tags: string[];
  comment: string | null;
  status: string;
  internalNote: string | null;
  handledBy: string | null;
  attendant: string | null;
  customer: { id: string; name: string; phone: string };
  passage: { occurredAt: string; product: string; amountXof: number };
}

export default function AvisPage() {
  const [status, setStatus] = useState('NEW');
  const [maxRating, setMaxRating] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi<Paged<Review>>('/admin/reviews', { status: status || undefined, maxRating: maxRating || undefined, page });

  return (
    <>
      <PageHeader title="Avis des clients" subtitle="Avis privés : seuls le gérant et l’administrateur les lisent." actions={
        <Button variant="secondary" onClick={() => api.download('/admin/exports/reviews', { from: '2024-01-01' }, 'avis.csv').catch(() => alert("L'export a échoué."))}>
          Exporter (Excel)
        </Button>
      } />
      <div className="mb-4 flex flex-wrap gap-2">
        <label htmlFor="st" className="sr-only">Statut</label>
        <Select id="st" value={status} onChange={(e) => (setStatus(e.target.value), setPage(1))} className="w-auto">
          <option value="NEW">À traiter</option>
          <option value="IN_PROGRESS">En cours</option>
          <option value="RESOLVED">Résolus</option>
          <option value="DISMISSED">Écartés</option>
          <option value="">Tous</option>
        </Select>
        <label htmlFor="rt" className="sr-only">Note</label>
        <Select id="rt" value={maxRating} onChange={(e) => (setMaxRating(e.target.value), setPage(1))} className="w-auto">
          <option value="">Toutes les notes</option>
          <option value="2">2 étoiles ou moins</option>
          <option value="3">3 étoiles ou moins</option>
        </Select>
      </div>
      {error && <ErrorBox message={error} />}
      {loading && !data && <Loading />}
      {data && data.items.length === 0 && (
        <Card>
          <Empty title={status === 'NEW' ? 'Aucun avis à traiter' : 'Aucun avis'} text="Les clients notent l’accueil depuis l’app après leur passage." />
        </Card>
      )}
      <div className="flex flex-col gap-3">
        {data?.items.map((r) => <ReviewCard key={r.id} review={r} onChange={reload} />)}
      </div>
      {data && data.items.length > 0 && <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} />}
    </>
  );
}

function ReviewCard({ review: r, onChange }: { review: Review; onChange: () => void }) {
  const [note, setNote] = useState(r.internalNote ?? '');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const update = async (status: string) => {
    setBusy(status);
    setError(null);
    try {
      await api.patch(`/admin/reviews/${r.id}`, { status, internalNote: note });
      onChange();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Enregistrement impossible.');
    } finally {
      setBusy(null);
    }
  };
  return (
    <Card className={r.rating <= 2 ? 'ring-2 ring-ola-red-soft' : ''}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-lg">
            <Stars rating={r.rating} /> <span className="text-sm text-ola-muted">sur {r.attendant ?? 'la station'}</span>
          </p>
          <p className="mt-1 text-sm text-ola-muted">
            <Link href={`/clients/fiche/?id=${r.customer.id}`} className="font-bold text-ola-green hover:underline">{r.customer.name}</Link> · {r.customer.phone} · {r.passage.product}{' '}
            {fmtXof(r.passage.amountXof)} le {fmtDateTime(r.passage.occurredAt)}
          </p>
        </div>
        <StatusBadge status={r.status} />
      </div>
      {r.comment && <p className="mt-3 text-[15px]">« {r.comment} »</p>}
      {r.tags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {r.tags.map((t) => (
            <span key={t} className="rounded-full bg-ola-ground px-2.5 py-0.5 text-xs font-semibold">{TAG_LABELS[t] ?? t}</span>
          ))}
        </div>
      )}
      <div className="mt-4 flex flex-col gap-2">
        <label htmlFor={`note-${r.id}`} className="text-sm font-semibold">Note interne (ce que vous avez fait)</label>
        <Textarea id={`note-${r.id}`} rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="ex. Client rappelé, toilettes réparées." />
        {error && <ErrorBox message={error} />}
        <div className="flex flex-wrap gap-2">
          {r.status !== 'IN_PROGRESS' && r.status !== 'RESOLVED' && <Button variant="secondary" busy={busy === 'IN_PROGRESS'} onClick={() => update('IN_PROGRESS')}>Je m’en occupe</Button>}
          {r.status !== 'RESOLVED' && <Button busy={busy === 'RESOLVED'} onClick={() => update('RESOLVED')}>Marquer résolu</Button>}
          {r.status !== 'DISMISSED' && r.status !== 'RESOLVED' && <Button variant="ghost" busy={busy === 'DISMISSED'} onClick={() => update('DISMISSED')}>Écarter (abusif)</Button>}
        </div>
        {r.handledBy && <p className="text-xs text-ola-muted">Traité par {r.handledBy}</p>}
      </div>
    </Card>
  );
}
