'use client';

import Link from 'next/link';
import { useState } from 'react';
import { DailyChart, DayPoint } from '@/components/DailyChart';
import { defaultPeriod, Period, PeriodFilter } from '@/components/PeriodFilter';
import { Badge, Card, Empty, ErrorBox, Loading, PageHeader, Table, Td, Th } from '@/components/ui';
import { fmtDate, fmtInt, fmtLiters, fmtXof } from '@/lib/format';
import { useApi } from '@/lib/hooks';

interface Dashboard {
  period: { from: string; to: string };
  customers: { total: number; new: number; active: number; returning: number };
  passages: { total: number; visits: number };
  fuelLiters: number;
  amountXof: number;
  byProduct: { productId: string; name: string; passages: number; amountXof: number; liters: number | null; points: number }[];
  points: { earned: number; redeemed: number; redemptions: number };
  reviews: { count: number; average: number | null; toProcess: number };
  alerts: { open: number; critical: number };
  daily: DayPoint[];
  capture: { rate: number; pumpedLiters: number; loyaltyLiters: number; shifts: number; gaps: number } | null;
  attendants: { id: string; name: string; active: boolean; passages: number; amountXof: number; signups: number; averageRating: number | null; reviews: number }[];
}

const plural = (n: number, word: string) => `${fmtInt(n)} ${word}${n > 1 ? 's' : ''}`;

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'alert' }) {
  return (
    <div className={`min-w-0 rounded-2xl p-4 ${tone === 'alert' ? 'bg-ola-red-soft' : 'bg-white'}`}>
      <p className="text-sm text-ola-muted">{label}</p>
      <p className={`tabular mt-1 truncate text-[28px] font-extrabold leading-tight ${tone === 'alert' ? 'text-ola-red' : ''}`}>{value}</p>
      {sub && <p className="mt-0.5 text-sm text-ola-muted">{sub}</p>}
    </div>
  );
}

export default function DashboardPage() {
  const [period, setPeriod] = useState<Period>(defaultPeriod);
  const { data: d, error, loading } = useApi<Dashboard>('/admin/dashboard', { from: period.from, to: period.to });

  return (
    <>
      <PageHeader
        title="Tableau de bord"
        subtitle={d ? `Du ${fmtDate(d.period.from + 'T12:00:00Z')} au ${fmtDate(d.period.to + 'T12:00:00Z')}` : undefined}
        actions={<PeriodFilter value={period} onChange={setPeriod} />}
      />
      {error && <ErrorBox message={error} />}
      {loading && !d && <Loading />}
      {d && (
        <div className={`flex flex-col gap-4 ${loading ? 'opacity-60' : ''}`}>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Clients inscrits" value={fmtInt(d.customers.total)} sub={`+${fmtInt(d.customers.new)} sur la période`} />
            <Stat
              label="Passages fidélité"
              value={fmtInt(d.passages.total)}
              sub={`${plural(d.customers.active, 'client')} · ${fmtInt(d.customers.returning)} revenu(s) 2 fois ou plus`}
            />
            <Stat label="Carburant fidélité" value={fmtLiters(d.fuelLiters)} sub={`${fmtXof(d.amountXof)} au total`} />
            <Stat label="Points" value={`+${fmtInt(d.points.earned)}`} sub={`${fmtInt(d.points.redeemed)} dépensés · ${fmtInt(d.points.redemptions)} cadeaux remis`} />
          </div>

          {(d.alerts.open > 0 || d.reviews.toProcess > 0) && (
            <div className="flex flex-wrap gap-3">
              {d.alerts.open > 0 && (
                <Link href="/alertes/" className="flex items-center gap-2 rounded-2xl bg-ola-red-soft px-4 py-3 text-sm font-bold text-ola-red hover:underline">
                  {d.alerts.open} alerte(s) anti-fraude à traiter{d.alerts.critical > 0 ? `, dont ${d.alerts.critical} critique(s)` : ''} →
                </Link>
              )}
              {d.reviews.toProcess > 0 && (
                <Link href="/avis/" className="flex items-center gap-2 rounded-2xl bg-ola-accent-soft px-4 py-3 text-sm font-bold text-ola-accent-text hover:underline">
                  {d.reviews.toProcess === 1 ? '1 nouvel avis à lire' : `${d.reviews.toProcess} nouveaux avis à lire`} →
                </Link>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <Card title="Litres de carburant fidélité par jour">
              {d.daily.every((x) => x.passages === 0) ? <Empty title="Aucun passage sur la période" /> : <DailyChart data={d.daily} />}
            </Card>
            <Card title="Par produit">
              {d.byProduct.length === 0 ? (
                <Empty title="Aucun passage sur la période" />
              ) : (
                <ul className="flex flex-col divide-y divide-ola-ground">
                  {d.byProduct.map((p) => (
                    <li key={p.productId} className="flex items-baseline justify-between gap-3 py-2.5 text-sm">
                      <span className="font-bold">{p.name}</span>
                      <span className="tabular text-right">
                        {p.liters !== null && <span className="mr-3 text-ola-muted">{fmtLiters(p.liters)}</span>}
                        <span className="font-bold">{fmtXof(p.amountXof)}</span>
                        <span className="ml-3 text-ola-muted">{plural(p.passages, 'passage')}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {d.capture ? (
                <Link href="/services/" className={`mt-4 block rounded-xl px-4 py-3 hover:underline ${d.capture.gaps > 0 ? 'bg-ola-red-soft' : 'bg-ola-brand-soft'}`}>
                  <span className="text-sm text-ola-muted">Taux de capture</span>
                  <span className="tabular block text-[26px] font-extrabold text-ola-ink">{Math.round(d.capture.rate * 100)} %</span>
                  <span className="text-xs text-ola-muted">
                    {fmtLiters(d.capture.loyaltyLiters)} pour des clients sur {fmtLiters(d.capture.pumpedLiters)} sortis des pompes ({plural(d.capture.shifts, 'service')})
                  </span>
                  {d.capture.gaps > 0 && <span className="mt-1 block text-sm font-bold text-ola-red">{d.capture.gaps} écart(s) avec les compteurs →</span>}
                </Link>
              ) : (
                <div className="mt-4 rounded-xl bg-ola-ground px-3 py-2 text-xs text-ola-muted">
                  Taux de capture (part des litres vendus à des clients identifiés) : il s’affichera dès que les pompistes fermeront leur service avec le relevé des compteurs.
                </div>
              )}
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <Card title="Pompistes sur la période">
              {d.attendants.length === 0 ? (
                <Empty title="Aucun pompiste" text="Ajoutez votre équipe dans « Personnel et téléphones »." />
              ) : (
                <Table minWidth={520}>
                  <thead>
                    <tr>
                      <Th>Pompiste</Th>
                      <Th right>Passages</Th>
                      <Th right>Montant</Th>
                      <Th right>Inscriptions</Th>
                      <Th right>Note</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.attendants.map((a, i) => (
                      <tr key={a.id}>
                        <Td>
                          <span className="font-bold">{i + 1}.</span> {a.name} {!a.active && <Badge>Désactivé</Badge>}
                        </Td>
                        <Td right>{fmtInt(a.passages)}</Td>
                        <Td right>{fmtXof(a.amountXof)}</Td>
                        <Td right>{fmtInt(a.signups)}</Td>
                        <Td right>{a.averageRating !== null ? `${a.averageRating.toLocaleString('fr-FR')} ★ (${a.reviews})` : '—'}</Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              )}
            </Card>
            <Card title="Avis clients">
              <p className="tabular text-[28px] font-extrabold">{d.reviews.average !== null ? `${d.reviews.average.toLocaleString('fr-FR')} ★` : '—'}</p>
              <p className="text-sm text-ola-muted">{fmtInt(d.reviews.count)} avis sur la période</p>
              <Link href="/avis/" className="mt-3 inline-block text-sm font-bold text-ola-brand hover:underline">
                Voir les avis →
              </Link>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
