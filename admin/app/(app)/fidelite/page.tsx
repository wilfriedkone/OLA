'use client';

import { FormEvent, useState } from 'react';
import { Button, Card, ErrorBox, Field, Input, Loading, PageHeader } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { CATEGORY_LABELS, fmtInt, fmtXof, VEHICLE_LABELS } from '@/lib/format';
import { useApi } from '@/lib/hooks';

interface Rule {
  id: string;
  category: string | null;
  productName: string | null;
  points: number;
  per: number;
  active: boolean;
}
interface Tier {
  id: string;
  name: string;
  rank: number;
  minPoints: number;
}
interface Settings {
  minVisitAmountXof: number;
  minHoursBetweenVisits: number;
  vehicleLiterCaps: Record<string, number>;
  dailyLiterCapPerCustomer: number;
  tierWindowMonths: number;
  requireOtpOnAssistedSignup: boolean;
  lowRatingAlertThreshold: number;
}
interface Loyalty {
  settings: Settings;
  rules: Rule[];
  tiers: Tier[];
}

export default function FidelitePage() {
  const { data, error, loading, reload } = useApi<Loyalty>('/admin/loyalty');
  return (
    <>
      <PageHeader title="Règles de fidélité" subtitle="Les points se calculent toujours sur la somme payée, jamais sur les litres. Chaque changement est inscrit au journal." />
      {error && <ErrorBox message={error} />}
      {loading && !data && <Loading />}
      {data && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <Card title="Points gagnés">
            <div className="flex flex-col gap-4">
              {(['FUEL', 'SHOP', 'SERVICE'] as const).map((cat) => (
                <RuleRow key={cat} category={cat} rule={data.rules.find((r) => r.active && r.category === cat && !r.productName) ?? null} onSaved={reload} />
              ))}
            </div>
          </Card>
          <TiersCard tiers={data.tiers} window={data.settings.tierWindowMonths} onSaved={reload} />
          <SettingsCard settings={data.settings} onSaved={reload} />
        </div>
      )}
    </>
  );
}

function RuleRow({ category, rule, onSaved }: { category: string; rule: Rule | null; onSaved: () => void }) {
  const [points, setPoints] = useState(String(rule?.points ?? 1));
  const [per, setPer] = useState(String(rule?.per ?? (category === 'FUEL' ? 1000 : 500)));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const changed = !rule || String(rule.points) !== points || String(rule.per) !== per;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post('/admin/loyalty/rules', { category, points: Number(points), per: Number(per) });
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Enregistrement impossible.');
    } finally {
      setBusy(false);
    }
  };
  const example = Number(per) > 0 ? Math.floor(10_000 / Number(per)) * Number(points) : 0;

  return (
    <form onSubmit={submit} className="rounded-xl bg-ola-ground p-3">
      <p className="font-bold">{CATEGORY_LABELS[category]}</p>
      <div className="mt-2 flex flex-wrap items-end gap-2 text-sm">
        <Field label="Points" htmlFor={`p-${category}`}>
          <Input id={`p-${category}`} type="number" min={1} value={points} onChange={(e) => setPoints(e.target.value)} className="w-24" />
        </Field>
        <span className="pb-2.5">par tranche de</span>
        <Field label="Tranche (F)" htmlFor={`t-${category}`}>
          <Input id={`t-${category}`} type="number" min={1} step={50} value={per} onChange={(e) => setPer(e.target.value)} className="w-32" />
        </Field>
        <Button type="submit" busy={busy} disabled={!changed} className="mb-0">Appliquer</Button>
      </div>
      <p className="mt-2 text-xs text-ola-muted">Exemple : {fmtXof(10_000)} rapportent {fmtInt(example)} points.{!rule && ' Aucune règle active : 0 point pour le moment.'}</p>
      {error && <ErrorBox message={error} />}
    </form>
  );
}

function TiersCard({ tiers, window, onSaved }: { tiers: Tier[]; window: number; onSaved: () => void }) {
  const [rows, setRows] = useState(tiers.map((t) => ({ name: t.name, minPoints: String(t.minPoints) })));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.put('/admin/loyalty/tiers', { tiers: rows.map((r) => ({ name: r.name, minPoints: Number(r.minPoints) })) });
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Enregistrement impossible.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title="Niveaux">
      <p className="mb-3 text-sm text-ola-muted">Calculés sur les points gagnés pendant les {window} derniers mois. Le premier niveau commence à 0.</p>
      <form onSubmit={submit} className="flex flex-col gap-2">
        {rows.map((r, i) => (
          <div key={i} className="flex flex-wrap items-end gap-2">
            <Field label={`Niveau ${i + 1}`} htmlFor={`tn-${i}`}>
              <Input id={`tn-${i}`} value={r.name} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} className="w-40" />
            </Field>
            <Field label="À partir de (points)" htmlFor={`tp-${i}`}>
              <Input id={`tp-${i}`} type="number" min={0} value={r.minPoints} disabled={i === 0} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, minPoints: e.target.value } : x)))} className="w-36" />
            </Field>
          </div>
        ))}
        {error && <ErrorBox message={error} />}
        <div className="flex gap-2 pt-1">
          {rows.length < 6 && <Button type="button" variant="ghost" onClick={() => setRows([...rows, { name: '', minPoints: '' }])}>+ Ajouter un niveau</Button>}
          <Button type="submit" busy={busy}>Enregistrer les niveaux</Button>
        </div>
      </form>
    </Card>
  );
}

function SettingsCard({ settings, onSaved }: { settings: Settings; onSaved: () => void }) {
  const [s, setS] = useState(settings);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const num = (k: keyof Settings) => (e: React.ChangeEvent<HTMLInputElement>) => setS({ ...s, [k]: Number(e.target.value) });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await api.put('/admin/loyalty/settings', {
        minVisitAmountXof: s.minVisitAmountXof,
        minHoursBetweenVisits: s.minHoursBetweenVisits,
        vehicleLiterCaps: s.vehicleLiterCaps,
        dailyLiterCapPerCustomer: s.dailyLiterCapPerCustomer,
        requireOtpOnAssistedSignup: s.requireOtpOnAssistedSignup,
        lowRatingAlertThreshold: s.lowRatingAlertThreshold,
      });
      setSaved(true);
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Enregistrement impossible.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Visites, plafonds et contrôles" className="xl:col-span-2">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Somme mini pour une visite (F)" htmlFor="minv">
            <Input id="minv" type="number" min={0} value={s.minVisitAmountXof} onChange={num('minVisitAmountXof')} />
          </Field>
          <Field label="Délai entre deux visites (h)" htmlFor="minh">
            <Input id="minh" type="number" min={0} value={s.minHoursBetweenVisits} onChange={num('minHoursBetweenVisits')} />
          </Field>
          <Field label="Plafond par client et par jour (L)" htmlFor="daily">
            <Input id="daily" type="number" min={1} value={s.dailyLiterCapPerCustomer} onChange={num('dailyLiterCapPerCustomer')} />
          </Field>
          <Field label="Alerte si la note est ≤" htmlFor="low">
            <Input id="low" type="number" min={1} max={5} value={s.lowRatingAlertThreshold} onChange={num('lowRatingAlertThreshold')} />
          </Field>
        </div>
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Plafond de litres par passage, selon le véhicule</legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {Object.keys(VEHICLE_LABELS).map((v) => (
              <Field key={v} label={VEHICLE_LABELS[v]} htmlFor={`cap-${v}`}>
                <Input id={`cap-${v}`} type="number" min={1} value={s.vehicleLiterCaps[v] ?? ''} onChange={(e) => setS({ ...s, vehicleLiterCaps: { ...s.vehicleLiterCaps, [v]: Number(e.target.value) } })} />
              </Field>
            ))}
          </div>
        </fieldset>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={s.requireOtpOnAssistedSignup} onChange={(e) => setS({ ...s, requireOtpOnAssistedSignup: e.target.checked })} className="h-4 w-4 accent-ola-green" />
          Code SMS obligatoire pour l’inscription à la pompe (évite les faux numéros, coûte un SMS par inscription)
        </label>
        {error && <ErrorBox message={error} />}
        <div className="flex items-center gap-3">
          <Button type="submit" busy={busy}>Enregistrer</Button>
          {saved && <span className="text-sm font-bold text-ola-green" role="status">Paramètres enregistrés</span>}
        </div>
      </form>
    </Card>
  );
}
