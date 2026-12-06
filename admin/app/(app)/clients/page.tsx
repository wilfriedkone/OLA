'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Badge, Button, Card, Empty, ErrorBox, Input, Loading, PageHeader, Pagination, Select, StatusBadge, Table, Td, Th } from '@/components/ui';
import { api, Paged } from '@/lib/api';
import { fmtDate, fmtInt } from '@/lib/format';
import { useApi } from '@/lib/hooks';

interface CustomerRow {
  id: string;
  name: string;
  phone: string;
  status: string;
  pointsBalance: number;
  visits: number;
  lastVisit: string | null;
  signupChannel: string;
  hasSmartphone: boolean;
  marketingConsent: boolean;
  createdAt: string;
}

export default function ClientsPage() {
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, loading } = useApi<Paged<CustomerRow>>('/admin/customers', { q: search || undefined, status: status || undefined, page });

  return (
    <>
      <PageHeader
        title="Clients"
        subtitle={data ? `${fmtInt(data.total)} client(s)` : undefined}
        actions={
          <Button variant="secondary" onClick={() => api.download('/admin/exports/customers', {}, 'clients.csv').catch(() => alert("L'export a échoué."))}>
            Exporter (Excel)
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSearch(q);
            setPage(1);
          }}
          className="flex gap-2"
        >
          <label htmlFor="q" className="sr-only">
            Rechercher
          </label>
          <Input id="q" placeholder="Nom ou numéro de téléphone" value={q} onChange={(e) => setQ(e.target.value)} className="w-64" />
          <Button type="submit">Rechercher</Button>
        </form>
        <label htmlFor="st" className="sr-only">
          Statut
        </label>
        <Select id="st" value={status} onChange={(e) => (setStatus(e.target.value), setPage(1))} className="w-auto">
          <option value="">Tous</option>
          <option value="ACTIVE">Actifs</option>
          <option value="BLOCKED">Bloqués</option>
        </Select>
      </div>
      <Card>
        {error && <ErrorBox message={error} />}
        {loading && !data && <Loading />}
        {data && data.items.length === 0 && <Empty title="Aucun client trouvé" text={search ? 'Vérifiez le nom ou le numéro.' : 'Les clients inscrits à la pompe ou dans l’app apparaîtront ici.'} />}
        {data && data.items.length > 0 && (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Client</Th>
                  <Th right>Points</Th>
                  <Th right>Visites</Th>
                  <Th>Dernier passage</Th>
                  <Th>Inscription</Th>
                  <Th>Statut</Th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((c) => (
                  <tr key={c.id}>
                    <Td>
                      <Link href={`/clients/fiche/?id=${c.id}`} className="font-bold text-ola-green hover:underline">
                        {c.name}
                      </Link>
                      <div className="text-xs text-ola-muted">{c.phone}</div>
                    </Td>
                    <Td right>{fmtInt(c.pointsBalance)}</Td>
                    <Td right>{fmtInt(c.visits)}</Td>
                    <Td>{fmtDate(c.lastVisit)}</Td>
                    <Td>
                      {fmtDate(c.createdAt)}{' '}
                      <span className="ml-1">
                        <Badge tone={c.signupChannel === 'CUSTOMER_APP' ? 'blue' : 'gray'}>{c.signupChannel === 'CUSTOMER_APP' ? 'App' : 'Pompe'}</Badge>
                      </span>
                    </Td>
                    <Td>
                      <StatusBadge status={c.status} />
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} />
          </>
        )}
      </Card>
    </>
  );
}
