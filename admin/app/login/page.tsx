'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { Button, ErrorBox, Field, Input } from '@/components/ui';
import { api, ApiError, session } from '@/lib/api';

export default function LoginPage() {
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<{ accessToken: string }>('/admin/auth/login', { phone, password });
      session.set(res.accessToken);
      router.replace('/');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Connexion impossible.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-ola-green px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-white">
          <p className="font-display text-3xl font-extrabold">OLA STATION</p>
          <p className="mt-1 text-[#CFE3DB]">Espace du gérant</p>
        </div>
        <form onSubmit={submit} className="flex flex-col gap-4 rounded-2xl bg-white p-6">
          <Field label="Numéro de téléphone" htmlFor="phone">
            <Input id="phone" type="tel" autoComplete="username" placeholder="07 00 00 01 00" value={phone} onChange={(e) => setPhone(e.target.value)} required />
          </Field>
          <Field label="Mot de passe" htmlFor="password">
            <Input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </Field>
          {error && <ErrorBox message={error} />}
          <Button type="submit" busy={busy} className="h-12 text-base">
            Se connecter
          </Button>
        </form>
      </div>
    </main>
  );
}
