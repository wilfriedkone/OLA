'use client';

import { FormEvent, useState } from 'react';
import { Badge, Button, Card, Empty, ErrorBox, Field, Input, Loading, Modal, PageHeader, Table, Td, Th } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { fmtDateTime, ROLE_LABELS } from '@/lib/format';
import { useApi, useMe } from '@/lib/hooks';

interface Staff {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  role: string;
  staffCode: string;
  active: boolean;
  hasBackOfficeAccess: boolean;
  blockedPhones: string[];
}
interface Device {
  id: string;
  name: string;
  active: boolean;
  lastSeenAt: string | null;
}

export default function PersonnelPage() {
  const me = useMe();
  const { data: staff, error, loading, reload } = useApi<Staff[]>('/admin/staff');
  const { data: devices, reload: reloadDevices } = useApi<Device[]>('/admin/devices');
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Staff | null>(null);
  const [newDevice, setNewDevice] = useState<Device | null>(null);
  const [deviceName, setDeviceName] = useState('');
  const [deviceError, setDeviceError] = useState<string | null>(null);

  const toggleDevice = async (d: Device) => {
    if (d.active && !window.confirm(`Désactiver « ${d.name} » ? Plus personne ne pourra s’y connecter (téléphone perdu ou volé).`)) return;
    await api.patch(`/admin/devices/${d.id}`, { active: !d.active }).catch(() => alert('Action impossible.'));
    reloadDevices();
  };

  return (
    <>
      <PageHeader title="Personnel et téléphones" actions={<Button onClick={() => setCreating(true)}>+ Nouveau pompiste</Button>} />
      <Card title="Équipe" className="mb-4">
        {error && <ErrorBox message={error} />}
        {loading && !staff && <Loading />}
        {staff && staff.length === 0 && <Empty title="Aucun employé" />}
        {staff && staff.length > 0 && (
          <Table>
            <thead>
              <tr>
                <Th>Nom</Th>
                <Th>Rôle</Th>
                <Th>Code</Th>
                <Th>Téléphone</Th>
                <Th>Numéros interdits</Th>
                <Th>État</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {staff.map((s) => (
                <tr key={s.id} className={s.active ? '' : 'opacity-60'}>
                  <Td><b>{s.firstName} {s.lastName}</b></Td>
                  <Td>{ROLE_LABELS[s.role] ?? s.role}</Td>
                  <Td className="tabular font-bold">{s.staffCode}</Td>
                  <Td>{s.phone}</Td>
                  <Td>{s.blockedPhones.length ? s.blockedPhones.join(', ') : <span className="text-ola-muted">—</span>}</Td>
                  <Td>{s.active ? <Badge tone="green">Actif</Badge> : <Badge>Désactivé</Badge>}</Td>
                  <Td>{s.id !== me?.user.id && s.role !== 'ORG_ADMIN' && <Button variant="ghost" className="h-8 px-3 text-xs" onClick={() => setEditing(s)}>Gérer</Button>}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        <p className="mt-3 text-xs text-ola-muted">Le pompiste se connecte sur le téléphone de la station avec son code et son PIN. Il ne peut pas créditer son propre numéro, ni ceux déclarés comme proches.</p>
      </Card>

      <Card title="Téléphones de la station">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setDeviceError(null);
            try {
              const d = await api.post<Device>('/admin/devices', { name: deviceName, stationId: me?.user.station?.id ?? me?.stations[0]?.id });
              setDeviceName('');
              setNewDevice(d);
              reloadDevices();
            } catch (err) {
              setDeviceError(err instanceof ApiError ? err.message : 'Enregistrement impossible.');
            }
          }}
          className="mb-3 flex flex-wrap items-end gap-2"
        >
          <Field label="Enregistrer un nouveau téléphone" htmlFor="dname">
            <Input id="dname" value={deviceName} onChange={(e) => setDeviceName(e.target.value)} placeholder="ex. Téléphone pompes 4-6" className="w-64" required />
          </Field>
          <Button type="submit">Enregistrer</Button>
        </form>
        {deviceError && <ErrorBox message={deviceError} />}
        {devices && devices.length > 0 && (
          <ul className="divide-y divide-ola-ground text-sm">
            {devices.map((d) => (
              <li key={d.id} className={`flex flex-wrap items-center justify-between gap-2 py-2.5 ${d.active ? '' : 'opacity-60'}`}>
                <span>
                  <b>{d.name}</b> {!d.active && <Badge tone="red">Désactivé</Badge>}
                  <div className="text-xs text-ola-muted">Dernière connexion : {fmtDateTime(d.lastSeenAt)} · identifiant <code className="select-all">{d.id}</code></div>
                </span>
                <Button variant={d.active ? 'danger' : 'secondary'} className="h-8 px-3 text-xs" onClick={() => toggleDevice(d)}>
                  {d.active ? 'Désactiver' : 'Réactiver'}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Modal open={newDevice !== null} title="Téléphone enregistré" onClose={() => setNewDevice(null)}>
        {newDevice && (
          <div className="flex flex-col gap-3 text-sm">
            <p>Au premier lancement de l’app pompiste sur ce téléphone, saisissez cet identifiant :</p>
            <code className="select-all break-all rounded-xl bg-ola-ground p-3 text-base font-bold">{newDevice.id}</code>
            <Button onClick={() => navigator.clipboard?.writeText(newDevice.id).catch(() => {})}>Copier</Button>
          </div>
        )}
      </Modal>
      <Modal open={creating} title="Nouveau pompiste" onClose={() => setCreating(false)}>
        {creating && <StaffForm stationId={me?.user.station?.id ?? me?.stations[0]?.id} onDone={() => (setCreating(false), reload())} />}
      </Modal>
      <Modal open={editing !== null} title={editing ? `${editing.firstName} ${editing.lastName}` : ''} onClose={() => setEditing(null)}>
        {editing && <ManageStaff key={editing.id} staff={editing} onDone={() => (setEditing(null), reload())} />}
      </Modal>
    </>
  );
}

function StaffForm({ stationId, onDone }: { stationId?: string; onDone: () => void }) {
  const [f, setF] = useState({ firstName: '', lastName: '', phone: '', staffCode: '', pin: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post('/admin/staff', { ...f, stationId, role: 'ATTENDANT' });
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Enregistrement impossible.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Prénom" htmlFor="fn"><Input id="fn" value={f.firstName} onChange={set('firstName')} required /></Field>
        <Field label="Nom" htmlFor="ln"><Input id="ln" value={f.lastName} onChange={set('lastName')} required /></Field>
      </div>
      <Field label="Téléphone" htmlFor="ph" hint="Son numéro est automatiquement interdit au crédit de points."><Input id="ph" type="tel" value={f.phone} onChange={set('phone')} placeholder="07 00 00 00 00" required /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Code personnel" htmlFor="code" hint="2 à 6 chiffres"><Input id="code" inputMode="numeric" value={f.staffCode} onChange={set('staffCode')} required /></Field>
        <Field label="PIN" htmlFor="pin" hint="4 chiffres, à lui communiquer"><Input id="pin" inputMode="numeric" maxLength={4} value={f.pin} onChange={set('pin')} required /></Field>
      </div>
      {error && <ErrorBox message={error} />}
      <div className="flex justify-end pt-2"><Button type="submit" busy={busy}>Créer</Button></div>
    </form>
  );
}

function ManageStaff({ staff, onDone }: { staff: Staff; onDone: () => void }) {
  const [pin, setPin] = useState('');
  const [phones, setPhones] = useState(staff.blockedPhones.join(', '));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const save = async (what: string, body: Record<string, unknown>) => {
    setBusy(what);
    setError(null);
    try {
      await api.patch(`/admin/staff/${staff.id}`, body);
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Enregistrement impossible.');
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="flex flex-col gap-5">
      <form onSubmit={(e) => (e.preventDefault(), save('phones', { blockedPhones: phones.split(',').map((p) => p.trim()).filter(Boolean) }))} className="flex flex-col gap-2">
        <Field label="Numéros de proches interdits" htmlFor="bp" hint="Séparés par des virgules. Ce pompiste ne pourra pas leur créditer de points.">
          <Input id="bp" value={phones} onChange={(e) => setPhones(e.target.value)} placeholder="07 00 00 00 00, 05 00 00 00 00" />
        </Field>
        <Button type="submit" variant="secondary" busy={busy === 'phones'}>Enregistrer les numéros</Button>
      </form>
      <form onSubmit={(e) => (e.preventDefault(), save('pin', { pin }))} className="flex flex-wrap items-end gap-2">
        <Field label="Nouveau PIN (oublié)" htmlFor="npin"><Input id="npin" inputMode="numeric" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value)} className="w-32" required /></Field>
        <Button type="submit" variant="secondary" busy={busy === 'pin'} className="mb-0">Changer le PIN</Button>
      </form>
      {error && <ErrorBox message={error} />}
      <div className="border-t border-ola-line pt-4">
        <Button variant={staff.active ? 'danger' : 'primary'} busy={busy === 'active'} onClick={() => save('active', { active: !staff.active })}>
          {staff.active ? 'Désactiver (départ, faute…)' : 'Réactiver'}
        </Button>
      </div>
    </div>
  );
}
