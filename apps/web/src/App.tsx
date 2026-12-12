// Persona: all staff on a shared device. M0 shell: pair device -> PIN -> home.
// Feature screens (token issue, triage, boards) arrive in M1+ inside <main>.
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, getDevice, setSession } from './api.ts';
import { DeviceSetup } from './components/DeviceSetup.tsx';
import { DraftBanner } from './components/DraftBanner.tsx';
import { LanguagePicker } from './components/LanguagePicker.tsx';
import { PinLock, type Session } from './components/PinLock.tsx';
import { useIdleLock } from './useIdleLock.ts';

interface DeviceInfo {
  label: string;
  location: string;
  department: { name: string };
  idleLockSeconds: number;
}

export function App() {
  const { t } = useTranslation();
  const [paired, setPaired] = useState(getDevice() !== null);
  const [device, setDevice] = useState<DeviceInfo | null>(null);
  const [session, setSessionState] = useState<Session | null>(null);
  const [signedOff, setSignedOff] = useState(false);

  useEffect(() => {
    if (!paired) return;
    api<DeviceInfo>('GET', '/device').then(setDevice, () => setPaired(false));
  }, [paired]);

  const lock = useCallback(() => {
    setSession(null);
    setSessionState(null);
  }, []);
  useIdleLock(session !== null, session?.idleLockSeconds ?? 120, lock);

  useEffect(() => {
    if (!session) return;
    api<{ clinicalSignoff: boolean }>('GET', '/auth/me').then(
      (m) => setSignedOff(m.clinicalSignoff),
      lock,
    );
  }, [session, lock]);

  return (
    <div className="min-h-screen">
      <DraftBanner signedOff={signedOff} />
      <header className="no-print flex flex-wrap items-center justify-between gap-2 border-b p-2">
        <span className="font-semibold">
          {device ? `${device.department.name} · ${device.label}` : ''}
        </span>
        <LanguagePicker />
      </header>
      {!paired ? (
        <DeviceSetup onPaired={() => setPaired(true)} />
      ) : !session ? (
        <PinLock deviceLabel={device?.location ?? ''} onUnlock={setSessionState} />
      ) : (
        <main className="p-4">
          <p className="text-xl">
            {session.staff.name} · {session.staff.loginRole}
          </p>
          <div className="mt-4 flex gap-2 no-print">
            <button className="rounded border px-4" onClick={() => window.print()}>
              {t('print.blankForm')}
            </button>
            <button className="rounded border px-4" onClick={lock}>
              🔒
            </button>
          </div>
        </main>
      )}
      {/* Space reserved for "Report a problem" on every screen (arrives in M7). */}
      <footer className="no-print fixed bottom-0 right-0 p-2">
        <button className="rounded border bg-white px-4 opacity-50" disabled>
          {t('error.reportProblem')}
        </button>
      </footer>
    </div>
  );
}
