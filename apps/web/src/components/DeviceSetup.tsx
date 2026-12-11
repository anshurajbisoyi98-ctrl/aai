// Persona: Hospital IT. Pairs this browser with a device registered on the admin screen.
// One-time per device; the secret is stored only on this device.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, ApiError, forgetDevice, saveDevice } from '../api.ts';

export function DeviceSetup({ onPaired }: { onPaired: () => void }) {
  const { t } = useTranslation();
  const [id, setId] = useState('');
  const [secret, setSecret] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function pair(e: React.FormEvent) {
    e.preventDefault();
    saveDevice({ id: id.trim(), secret: secret.trim() });
    try {
      await api('GET', '/device');
      onPaired();
    } catch (err) {
      forgetDevice();
      setError(
        err instanceof ApiError
          ? t(err.code === 'NETWORK' ? 'error.network' : 'device.notRegistered')
          : String(err),
      );
    }
  }

  return (
    <form onSubmit={pair} className="mx-auto mt-8 flex max-w-md flex-col gap-3 p-4">
      <p className="text-lg">{t('device.notRegistered')}</p>
      <label className="flex flex-col">
        Device ID
        <input
          className="rounded border px-3"
          value={id}
          onChange={(e) => setId(e.target.value)}
          required
        />
      </label>
      <label className="flex flex-col">
        Device secret
        <input
          className="rounded border px-3"
          type="password"
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
          required
        />
      </label>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      <button className="rounded bg-gray-800 text-white">{t('device.register')}</button>
    </form>
  );
}
