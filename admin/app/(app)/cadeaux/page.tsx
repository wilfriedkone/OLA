'use client';

import { FormEvent, useState } from 'react';
import { Badge, Button, Card, Empty, ErrorBox, Field, Input, Loading, Modal, PageHeader, Table, Td, Th } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { fmtInt } from '@/lib/format';
import { useApi } from '@/lib/hooks';

interface Reward {
  id: string;
  name: string;
  description: string | null;
  pointsCost: number;
  stock: number | null;
  maxPerCustomer: number | null;
  minTierRank: number | null;
  active: boolean;
  redeemed: number;
}

export default function CadeauxPage() {
  const { data, error, loading, reload } = useApi<Reward[]>('/admin/rewards');
  const [editing, setEditing] = useState<Reward | 'new' | null>(null);

  return (
    <>
      <PageHeader title="Cadeaux" subtitle="Ce que les clients obtiennent avec leurs points. Le pompiste les remet, confirmés par le code du client." actions={<Button onClick={() => setEditing('new')}>+ Nouveau cadeau</Button>} />
      <Card>
        {error && <ErrorBox message={error} />}
        {loading && !data && <Loading />}
        {data && data.length === 0 && <Empty title="Aucun cadeau" text="Ajoutez par exemple une boisson offerte ou un lavage." />}
        {data && data.length > 0 && (
          <Table>
            <thead>
              <tr>
                <Th>Cadeau</Th>
                <Th right>Points</Th>
                <Th right>Stock</Th>
                <Th right>Limite par client</Th>
                <Th right>Remis</Th>
                <Th>État</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {data.map((r) => (
                <tr key={r.id} className={r.active ? '' : 'opacity-60'}>
                  <Td>
                    <b>{r.name}</b>
                    {r.description && <div className="text-xs text-ola-muted">{r.description}</div>}
                  </Td>
                  <Td right>{fmtInt(r.pointsCost)}</Td>
                  <Td right>{r.stock === null ? 'Illimité' : r.stock === 0 ? <Badge tone="red">Épuisé</Badge> : fmtInt(r.stock)}</Td>
                  <Td right>{r.maxPerCustomer ?? '—'}</Td>
                  <Td right>{fmtInt(r.redeemed)}</Td>
                  <Td>{r.active ? <Badge tone="green">Proposé</Badge> : <Badge>Retiré</Badge>}</Td>
                  <Td>
                    <Button variant="ghost" className="h-8 px-3 text-xs" onClick={() => setEditing(r)}>Modifier</Button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <Modal open={editing !== null} title={editing && editing !== 'new' ? 'Modifier le cadeau' : 'Nouveau cadeau'} onClose={() => setEditing(null)}>
        <RewardForm key={editing && editing !== 'new' ? editing.id : 'new'} current={editing && editing !== 'new' ? editing : null} onDone={() => (setEditing(null), reload())} />
      </Modal>
    </>
  );
}

function RewardForm({ current, onDone }: { current: Reward | null; onDone: () => void }) {
  const [name, setName] = useState(current?.name ?? '');
  const [description, setDescription] = useState(current?.description ?? '');
  const [pointsCost, setPointsCost] = useState(String(current?.pointsCost ?? ''));
  const [stock, setStock] = useState(current?.stock === null || current?.stock === undefined ? '' : String(current.stock));
  const [max, setMax] = useState(current?.maxPerCustomer ? String(current.maxPerCustomer) : '');
  const [active, setActive] = useState(current?.active ?? true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const payload = {
      name,
      description: description || null,
      pointsCost: Number(pointsCost),
      stock: stock === '' ? null : Number(stock),
      maxPerCustomer: max === '' ? null : Number(max),
      active,
    };
    try {
      if (current) await api.patch(`/admin/rewards/${current.id}`, payload);
      else await api.post('/admin/rewards', payload);
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Enregistrement impossible.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <Field label="Nom" htmlFor="name">
        <Input id="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="ex. Lavage offert" required />
      </Field>
      <Field label="Description (facultatif)" htmlFor="desc">
        <Input id="desc" value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Points" htmlFor="pts">
          <Input id="pts" type="number" min={1} inputMode="numeric" value={pointsCost} onChange={(e) => setPointsCost(e.target.value)} required />
        </Field>
        <Field label="Stock" htmlFor="stock" hint="Vide : illimité">
          <Input id="stock" type="number" min={0} inputMode="numeric" value={stock} onChange={(e) => setStock(e.target.value)} />
        </Field>
        <Field label="Par client" htmlFor="max" hint="Vide : sans limite">
          <Input id="max" type="number" min={1} inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value)} />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="h-4 w-4 accent-ola-green" />
        Proposé aux clients
      </label>
      {error && <ErrorBox message={error} />}
      <div className="flex justify-end pt-2">
        <Button type="submit" busy={busy}>{current ? 'Enregistrer' : 'Créer le cadeau'}</Button>
      </div>
    </form>
  );
}
