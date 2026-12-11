// Persona: any staff member taking over a shared counter or triage tablet.
// One primary action: staff code + PIN -> unlock. (Excluded from tap budgets, Section 9.)
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, ApiError, setSession } from '../api.ts';

export interface Session {
  token: string;
  staff: { id: string; name: string; loginRole: string; departmentId: string | null };
  idleLockSeconds: number;
}

export function PinLock({
  deviceLabel,
  onUnlock,
}: {
  deviceLabel: string;
  onUnlock: (s: Session) => void;
}) {
  const { t } = useTranslation();
  const [staffCode, setStaffCode] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const s = await api<Session>('POST', '/auth/pin', { staffCode: staffCode.trim(), pin });
      setSession(s.token);
      onUnlock(s);
    } catch (err) {
      setPin('');
      if (!(err instanceof ApiError)) return setError(String(err));
      if (err.code === 'NETWORK') return setError(t('error.network'));
      if (err.status === 423 || err.status === 429) return setError(t('lock.locked'));
      if (err.status === 401 && err.code === 'WRONG_CREDENTIALS') return setError(t('lock.wrong'));
      setError(err.hint);
    }
  }

  return (
    <form onSubmit={submit} className="mx-auto mt-8 flex max-w-sm flex-col gap-3 p-4">
      <h1 className="text-2xl font-bold">{t('lock.title')}</h1>
      <p className="text-gray-600">{deviceLabel}</p>
      <label className="flex flex-col">
        {t('lock.staffCode')}
        <input
          className="rounded border px-3 text-xl"
          autoComplete="off"
          value={staffCode}
          onChange={(e) => setStaffCode(e.target.value)}
          required
        />
      </label>
      <label className="flex flex-col">
        {t('lock.pin')}
        <input
          className="rounded border px-3 text-xl tracking-widest"
          type="password"
          inputMode="numeric"
          pattern="\d{4,6}"
          maxLength={6}
          autoComplete="off"
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          required
        />
      </label>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      <button className="rounded bg-gray-800 text-xl text-white">{t('lock.submit')}</button>
    </form>
  );
}
