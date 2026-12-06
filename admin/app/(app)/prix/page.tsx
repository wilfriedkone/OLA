'use client';

import { FormEvent, useState } from 'react';
import { Button, Card, Empty, ErrorBox, Field, Input, Loading, PageHeader, Select } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { fmtDateTime, fmtLiters, fmtXof } from '@/lib/format';
import { useApi, useMe } from '@/lib/hooks';

interface ProductPrice {
  id: string;
  name: string;
  unit: 'LITER' | 'AMOUNT';
  currentPriceXof: number | null;
  currentSince: string | null;
  upcoming: { unitPriceXof: number; validFrom: string }[];
  history: { unitPriceXof: number; validFrom: string; setBy: string | null }[];
}

export default function PrixPage() {
  const me = useMe();
  const [stationId, setStationId] = useState(me?.user.station?.id ?? me?.stations[0]?.id ?? '');
  const { data, error, loading, reload } = useApi<ProductPrice[]>(stationId ? '/admin/prices' : null, { stationId });
  const fuels = data?.filter((p) => p.unit === 'LITER') ?? [];

  return (
    <>
      <PageHeader
        title="Prix du jour"
        subtitle="Le prix au litre sert à calculer les litres à partir de la somme donnée par le client. Les passages déjà enregistrés gardent leur prix."
        actions={
          (me?.stations.length ?? 0) > 1 && (
            <>
              <label htmlFor="station" className="sr-only">Station</label>
              <Select id="station" value={stationId} onChange={(e) => setStationId(e.target.value)} className="w-auto">
                {me?.stations.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </>
          )
        }
      />
      {error && <ErrorBox message={error} />}
      {loading && !data && <Loading />}
      {data && fuels.length === 0 && <Card><Empty title="Aucun carburant configuré" /></Card>}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {fuels.map((p) => <PriceCard key={p.id} product={p} stationId={stationId} onSaved={reload} />)}
      </div>
    </>
  );
}

function PriceCard({ product: p, stationId, onSaved }: { product: ProductPrice; stationId: string; onSaved: () => void }) {
  const [price, setPrice] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const value = Number(price);
  const example = value > 0 ? Math.round((10_000 * 100) / value) / 100 : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!window.confirm(`Nouveau prix du ${p.name} : ${fmtXof(value)} le litre, à partir de maintenant ?`)) return;
    setBusy(true);
    setError(null);
    try {
      await api.post('/admin/prices', { stationId, productId: p.id, unitPriceXof: value });
      setPrice('');
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Enregistrement impossible.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title={p.name}>
      <p className="tabular text-[34px] font-extrabold leading-tight">{p.currentPriceXof ? `${fmtXof(p.currentPriceXof)} / L` : 'Pas de prix'}</p>
      <p className="text-sm text-ola-muted">{p.currentSince ? `Depuis le ${fmtDateTime(p.currentSince)}` : 'Les pompistes ne peuvent pas enregistrer ce carburant sans prix.'}</p>
      <form onSubmit={submit} className="mt-4 flex flex-wrap items-end gap-2">
        <Field label="Nouveau prix (F / litre)" htmlFor={`price-${p.id}`} hint={example ? `Exemple : 10 000 F donneront ${fmtLiters(example)}` : undefined}>
          <Input id={`price-${p.id}`} type="number" min={1} inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} className="w-40" required />
        </Field>
        <Button type="submit" busy={busy} className="mb-[22px]">Appliquer</Button>
      </form>
      {error && <ErrorBox message={error} />}
      {p.history.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-bold text-ola-green">Historique des prix</summary>
          <ul className="mt-2 divide-y divide-ola-ground">
            {p.history.map((h, i) => (
              <li key={i} className="flex justify-between py-1.5">
                <span>{fmtDateTime(h.validFrom)}{h.setBy ? ` · ${h.setBy}` : ''}</span>
                <b className="tabular">{fmtXof(h.unitPriceXof)}</b>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Card>
  );
}
