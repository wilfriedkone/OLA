'use client';

import { FormEvent, useState } from 'react';
import { Badge, Button, Card, Empty, ErrorBox, Field, Input, Loading, Modal, PageHeader, Select, StatusBadge, Textarea } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { fmtDateTime, KIND_LABELS } from '@/lib/format';
import { useApi } from '@/lib/hooks';

interface Announcement {
  id: string;
  kind: 'OFFER' | 'EVENT' | 'NEWS';
  title: string;
  body: string;
  startsAt: string | null;
  endsAt: string | null;
  location: string | null;
  conditions: string | null;
  targetTierRanks: number[];
  hasClaimableGift: boolean;
  status: string;
  publishAt: string | null;
  claims: number;
}
interface Tier {
  rank: number;
  name: string;
}

const toLocalInput = (d: string | null) => (d ? new Date(new Date(d).getTime()).toISOString().slice(0, 16) : '');

export default function OffresPage() {
  const { data, error, loading, reload } = useApi<Announcement[]>('/admin/announcements');
  const { data: loyalty } = useApi<{ tiers: Tier[] }>('/admin/loyalty');
  const [editing, setEditing] = useState<Announcement | 'new' | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const act = async (a: Announcement, action: 'publish' | 'archive') => {
    if (action === 'publish' && !window.confirm(`Publier « ${a.title} » ? Les clients concernés la verront dans leur app.`)) return;
    setBusy(a.id + action);
    await api.post(`/admin/announcements/${a.id}/${action}`).catch((e) => alert(e instanceof ApiError ? e.message : 'Action impossible.'));
    setBusy(null);
    reload();
  };
  const tierName = (r: number) => loyalty?.tiers.find((t) => t.rank === r)?.name ?? `Niveau ${r}`;

  return (
    <>
      <PageHeader
        title="Offres et événements"
        subtitle="Ce que vos clients voient dans l’onglet « Offres » de leur app."
        actions={<Button onClick={() => setEditing('new')}>+ Nouvelle annonce</Button>}
      />
      {error && <ErrorBox message={error} />}
      {loading && !data && <Loading />}
      {data && data.length === 0 && (
        <Card>
          <Empty title="Aucune annonce" text="Créez une offre (ex. lavage à -20 % le mardi) ou un événement (ex. match sur grand écran)." />
        </Card>
      )}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {data?.map((a) => (
          <Card key={a.id} className={a.status === 'ARCHIVED' ? 'opacity-60' : ''}>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={a.kind === 'EVENT' ? 'amber' : 'green'}>{KIND_LABELS[a.kind]}</Badge>
              <StatusBadge status={a.status} />
              {a.targetTierRanks.length > 0 && <Badge tone="blue">Réservé : {a.targetTierRanks.map(tierName).join(', ')}</Badge>}
              {a.hasClaimableGift && <Badge tone="amber">Cadeau à l’accueil · {a.claims} remis</Badge>}
            </div>
            <h2 className="mt-2 font-display text-xl font-extrabold">{a.title}</h2>
            {a.startsAt && <p className="text-sm font-bold text-ola-accent-text">{fmtDateTime(a.startsAt)}</p>}
            <p className="mt-1 text-sm">{a.body}</p>
            {a.conditions && <p className="mt-1 text-xs text-ola-muted">{a.conditions}</p>}
            {a.status !== 'ARCHIVED' && (
              <div className="mt-4 flex flex-wrap gap-2">
                <Button variant="ghost" onClick={() => setEditing(a)}>Modifier</Button>
                {a.status === 'DRAFT' && <Button busy={busy === a.id + 'publish'} onClick={() => act(a, 'publish')}>Publier</Button>}
                {a.status === 'PUBLISHED' && <Button variant="danger" busy={busy === a.id + 'archive'} onClick={() => act(a, 'archive')}>Retirer</Button>}
              </div>
            )}
          </Card>
        ))}
      </div>
      <AnnouncementForm value={editing} tiers={loyalty?.tiers ?? []} onClose={() => setEditing(null)} onSaved={reload} />
    </>
  );
}

function AnnouncementForm({ value, tiers, onClose, onSaved }: { value: Announcement | 'new' | null; tiers: Tier[]; onClose: () => void; onSaved: () => void }) {
  const current = value && value !== 'new' ? value : null;
  const key = value === null ? 'closed' : current?.id ?? 'new';
  return (
    <Modal open={value !== null} title={current ? 'Modifier l’annonce' : 'Nouvelle annonce'} onClose={onClose}>
      <AnnouncementFields key={key} current={current} tiers={tiers} onClose={onClose} onSaved={onSaved} />
    </Modal>
  );
}

function AnnouncementFields({ current, tiers, onClose, onSaved }: { current: Announcement | null; tiers: Tier[]; onClose: () => void; onSaved: () => void }) {
  const [kind, setKind] = useState(current?.kind ?? 'EVENT');
  const [title, setTitle] = useState(current?.title ?? '');
  const [body, setBody] = useState(current?.body ?? '');
  const [startsAt, setStartsAt] = useState(toLocalInput(current?.startsAt ?? null));
  const [location, setLocation] = useState(current?.location ?? '');
  const [conditions, setConditions] = useState(current?.conditions ?? '');
  const [ranks, setRanks] = useState<number[]>(current?.targetTierRanks ?? []);
  const [gift, setGift] = useState(current?.hasClaimableGift ?? false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const start = startsAt ? new Date(startsAt) : null;
    const payload = {
      kind,
      title,
      body,
      startsAt: start?.toISOString() ?? null,
      endsAt: start && kind === 'EVENT' ? new Date(start.getTime() + 4 * 3_600_000).toISOString() : null,
      location: location || null,
      conditions: conditions || null,
      targetTierRanks: ranks,
      hasClaimableGift: gift,
    };
    try {
      if (current) await api.patch(`/admin/announcements/${current.id}`, payload);
      else await api.post('/admin/announcements', payload);
      onClose();
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Enregistrement impossible.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <Field label="Type" htmlFor="kind">
        <Select id="kind" value={kind} onChange={(e) => setKind(e.target.value as Announcement['kind'])}>
          <option value="EVENT">Événement (match, soirée…)</option>
          <option value="OFFER">Offre (promotion)</option>
          <option value="NEWS">Information</option>
        </Select>
      </Field>
      <Field label="Titre" htmlFor="title">
        <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="ex. Match sur grand écran" required />
      </Field>
      <Field label="Texte" htmlFor="body">
        <Textarea id="body" rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Ce que le client doit savoir." required />
      </Field>
      {kind !== 'NEWS' && (
        <Field label={kind === 'EVENT' ? 'Date et heure' : 'Début de l’offre (facultatif)'} htmlFor="start">
          <Input id="start" type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
        </Field>
      )}
      {kind === 'EVENT' && (
        <Field label="Lieu" htmlFor="loc">
          <Input id="loc" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="ex. Espace boutique" />
        </Field>
      )}
      <Field label="Conditions" htmlFor="cond">
        <Input id="cond" value={conditions} onChange={(e) => setConditions(e.target.value)} placeholder="ex. Sur présentation du QR code" />
      </Field>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1 text-sm font-semibold">Pour qui ?</legend>
        <span className="text-xs text-ola-muted">Rien de coché : tous les clients.</span>
        <div className="flex flex-wrap gap-3">
          {tiers.map((t) => (
            <label key={t.rank} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={ranks.includes(t.rank)} onChange={(e) => setRanks(e.target.checked ? [...ranks, t.rank] : ranks.filter((r) => r !== t.rank))} className="h-4 w-4 accent-ola-brand" />
              {t.name}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={gift} onChange={(e) => setGift(e.target.checked)} className="h-4 w-4 accent-ola-brand" />
        Un cadeau est remis à l’accueil (une fois par client)
      </label>
      {error && <ErrorBox message={error} />}
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="ghost" onClick={onClose}>Annuler</Button>
        <Button type="submit" busy={busy}>{current ? 'Enregistrer' : 'Créer le brouillon'}</Button>
      </div>
    </form>
  );
}
