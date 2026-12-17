'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ReactNode, useEffect, useState } from 'react';
import { api, session } from '@/lib/api';
import { ROLE_LABELS } from '@/lib/format';
import { Me, MeContext } from '@/lib/hooks';

const NAV = [
  { href: '/', label: 'Tableau de bord' },
  { href: '/passages/', label: 'Passages' },
  { href: '/services/', label: 'Services et compteurs' },
  { href: '/clients/', label: 'Clients' },
  { href: '/avis/', label: 'Avis', badge: 'reviews' as const },
  { href: '/alertes/', label: 'Alertes', badge: 'alerts' as const },
  { href: '/offres/', label: 'Offres et événements' },
  { href: '/cadeaux/', label: 'Cadeaux' },
  { href: '/prix/', label: 'Prix du jour' },
  { href: '/fidelite/', label: 'Règles de fidélité' },
  { href: '/personnel/', label: 'Personnel et téléphones' },
];

/** Cadre de toutes les pages connectées : menu, gérant connecté, compteurs à traiter. */
export function Shell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  const [counts, setCounts] = useState<{ reviews: number; alerts: number }>({ reviews: 0, alerts: 0 });
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!session.get()) {
      router.replace('/login/');
      return;
    }
    api.get<Me>('/admin/me').then(setMe).catch(() => router.replace('/login/'));
  }, [router]);

  useEffect(() => {
    if (!me) return;
    Promise.all([
      api.get<{ total: number }>('/admin/reviews', { status: 'NEW', limit: 1 }),
      api.get<{ total: number }>('/admin/alerts', { status: 'OPEN', limit: 1 }),
    ])
      .then(([r, a]) => setCounts({ reviews: r.total, alerts: a.total }))
      .catch(() => {});
    setMenuOpen(false);
  }, [me, pathname]);

  if (!me) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-ola-muted">Chargement de votre espace…</div>;
  }

  const logout = () => {
    session.clear();
    router.replace('/login/');
  };
  const active = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href.replace(/\/$/, '')));

  return (
    <MeContext.Provider value={me}>
      <div className="flex min-h-screen flex-col lg:flex-row">
        <div className="flex items-center justify-between bg-ola-ink px-4 py-3 text-white lg:hidden">
          <span className="font-display text-lg font-extrabold">OLA STATION</span>
          <button onClick={() => setMenuOpen((o) => !o)} aria-expanded={menuOpen} className="rounded-lg px-3 py-1.5 text-sm font-bold ring-1 ring-white/30">
            Menu
          </button>
        </div>
        <nav aria-label="Menu principal" className={`${menuOpen ? 'block' : 'hidden'} w-full shrink-0 bg-ola-ink px-3 py-5 text-white lg:block lg:w-60 lg:py-6`}>
          <div className="mb-6 hidden items-center gap-2.5 px-2 lg:flex">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ola-green text-lg text-ola-amber" aria-hidden>
              ●
            </span>
            <span className="font-display text-lg font-extrabold">OLA STATION</span>
          </div>
          <ul className="flex flex-col gap-0.5">
            {NAV.map((n) => {
              const count = n.badge ? counts[n.badge] : 0;
              return (
                <li key={n.href}>
                  <Link
                    href={n.href}
                    aria-current={active(n.href) ? 'page' : undefined}
                    className={`flex items-center justify-between rounded-xl px-3 py-2.5 text-sm ${active(n.href) ? 'bg-ola-green font-bold' : 'text-[#D5DDD8] hover:bg-white/5'}`}
                  >
                    {n.label}
                    {count > 0 && (
                      <span className={`rounded-full px-2 text-xs font-extrabold ${n.badge === 'alerts' ? 'bg-ola-red text-white' : 'bg-ola-amber text-ola-ink'}`}>{count}</span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
          <div className="mt-8 border-t border-white/10 px-3 pt-4 text-sm">
            <p className="font-bold">
              {me.user.firstName} {me.user.lastName}
            </p>
            <p className="text-[#B8C5BE]">
              {ROLE_LABELS[me.user.role] ?? me.user.role}
              {me.user.station ? ` · ${me.user.station.name}` : ''}
            </p>
            <button onClick={logout} className="mt-3 text-sm font-bold text-ola-amber hover:underline">
              Se déconnecter
            </button>
          </div>
        </nav>
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </MeContext.Provider>
  );
}
