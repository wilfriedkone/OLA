'use client';

import Link from 'next/link';
import { useState } from 'react';
import { defaultPeriod, Period, PeriodFilter } from '@/components/PeriodFilter';
import { Badge, Button, Card, Empty, ErrorBox, Field, Input, Loading, Modal, PageHeader, Pagination, Select, StatusBadge, Table, Td, Textarea, Th } from '@/components/ui';
import { api, ApiError, Paged } from '@/lib/api';
import { fmtDateTime, fmtLiters, fmtXof, PAYMENT_LABELS } from '@/lib/format';
import { useApi } from '@/lib/hooks';

interface Passage {
  id: string;
  occurredAt: string;
  customer: { id: string; name: string; phone: string };
  attendant: string;
  product: string;
  amountXof: number;
  liters: number | null;
  unitPriceXof: number | null;
  pointsAwarded: number;
  paymentMethod: string;
  status: string;
  rejectionCode: string | null;
  syncedLate: boolean;
  cancelReason: string | null;
}

export default function PassagesPage() {
  const [period, setPeriod] = useState<Period>(defaultPeriod);
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [cancelling, setCancelling] = useState<Passage | null>(null);
  const [exporting, setExporting] = useState(false);
  const { data, error, loading, reload } = useApi<Paged<Passage>>('/admin/transactions', { ...period, status: status || undefined, q: search || undefined, page });

  return (
    <>
      <PageHeader
        title="Passages"
        subtitle="Chaque passage fidélité enregistré par les pompistes."
        actions={
          <Button
            variant="secondary"
            busy={exporting}
            onClick={async () => {
              setExporting(true);
              await api.download('/admin/exports/transactions', { ...period }, 'passages.csv').catch(() => alert("L'export a échoué."));
              setExporting(false);
            }}
          >
            Exporter (Excel)
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <PeriodFilter
          value={period}
          onChange={(p) => {
            setPeriod(p);
            setPage(1);
          }}
        />
        <label className="sr-only" htmlFor="status">
          Statut
        </label>
        <Select id="status" value={status} onChange={(e) => (setStatus(e.target.value), setPage(1))} className="w-auto">
          <option value="">Tous les statuts</option>
          <option value="VALIDATED">Validés</option>
          <option value="REJECTED">Refusés</option>
          <option value="CANCELLED">Annulés</option>
        </Select>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSearch(q);
            setPage(1);
          }}
          className="flex gap-2"
        >
          <label className="sr-only" htmlFor="search">
            Client
          </label>
          <Input id="search" placeholder="Client : nom ou numéro" value={q} onChange={(e) => setQ(e.target.value)} className="w-56" />
          <Button type="submit" variant="ghost">
            Rechercher
          </Button>
        </form>
      </div>
      <Card>
        {error && <ErrorBox message={error} />}
        {loading && !data && <Loading />}
        {data && data.items.length === 0 && <Empty title="Aucun passage" text="Changez la période ou les filtres." />}
        {data && data.items.length > 0 && (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Date</Th>
                  <Th>Client</Th>
                  <Th>Produit</Th>
                  <Th right>Somme</Th>
                  <Th right>Litres</Th>
                  <Th right>Points</Th>
                  <Th>Pompiste</Th>
                  <Th>Statut</Th>
                  <Th />
                </tr>
              </thead>
              <tbody className={loading ? 'opacity-60' : ''}>
                {data.items.map((t) => (
                  <tr key={t.id}>
                    <Td className="whitespace-nowrap">
                      {fmtDateTime(t.occurredAt)}
                      {t.syncedLate && (
                        <span className="ml-1">
                          <Badge tone="blue">hors ligne</Badge>
                        </span>
                      )}
                    </Td>
                    <Td>
                      <Link href={`/clients/fiche/?id=${t.customer.id}`} className="font-bold text-ola-green hover:underline">
                        {t.customer.name}
                      </Link>
                      <div className="text-xs text-ola-muted">{t.customer.phone}</div>
                    </Td>
                    <Td>
                      {t.product}
                      <div className="text-xs text-ola-muted">{PAYMENT_LABELS[t.paymentMethod]}</div>
                    </Td>
                    <Td right>{fmtXof(t.amountXof)}</Td>
                    <Td right>{t.liters !== null ? fmtLiters(t.liters) : '—'}</Td>
                    <Td right>{t.status === 'VALIDATED' ? `+${t.pointsAwarded}` : '0'}</Td>
                    <Td>{t.attendant}</Td>
                    <Td>
                      <StatusBadge status={t.status} />
                      {(t.cancelReason || t.rejectionCode) && <div className="mt-1 max-w-[180px] text-xs text-ola-muted">{t.cancelReason ?? t.rejectionCode}</div>}
                    </Td>
                    <Td>
                      {t.status === 'VALIDATED' && (
                        <Button variant="danger" className="h-8 px-3 text-xs" onClick={() => setCancelling(t)}>
                          Annuler
                        </Button>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} />
          </>
        )}
      </Card>
      <CancelModal passage={cancelling} onClose={() => setCancelling(null)} onDone={reload} />
    </>
  );
}

function CancelModal({ passage, onClose, onDone }: { passage: Passage | null; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const close = () => {
    setReason('');
    setError(null);
    onClose();
  };
  return (
    <Modal open={passage !== null} title="Annuler ce passage" onClose={close}>
      {passage && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              await api.post(`/admin/transactions/${passage.id}/cancel`, { reason });
              close();
              onDone();
            } catch (err) {
              setError(err instanceof ApiError ? err.message : "L'annulation a échoué.");
            } finally {
              setBusy(false);
            }
          }}
          className="flex flex-col gap-4"
        >
          <p className="text-sm">
            <b>{passage.customer.name}</b> · {passage.product} {fmtXof(passage.amountXof)} · {fmtDateTime(passage.occurredAt)}
            <br />
            Les <b>{passage.pointsAwarded} points</b> gagnés seront retirés du solde du client. L&apos;annulation est inscrite au journal.
          </p>
          <Field label="Motif de l'annulation" htmlFor="reason">
            <Textarea id="reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="ex. Erreur de saisie du pompiste" required />
          </Field>
          {error && <ErrorBox message={error} />}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={close}>
              Retour
            </Button>
            <Button type="submit" busy={busy} className="bg-ola-red hover:bg-[#8C1D18]">
              Annuler le passage
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
