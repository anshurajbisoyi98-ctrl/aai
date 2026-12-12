// Persona: all staff on a shared device. Pair device -> PIN -> role's screens.
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, getDevice, setSession } from './api.ts';
import { CounterLogForm } from './components/CounterLogForm.tsx';
import { TriageForm } from './components/TriageForm.tsx';
import { Board } from './screens/Board.tsx';
import { DeviceSetup } from './components/DeviceSetup.tsx';
import { DraftBanner } from './components/DraftBanner.tsx';
import { LanguagePicker } from './components/LanguagePicker.tsx';
import { PinLock, type Session } from './components/PinLock.tsx';
import { printRegion } from './print.ts';
import { IssueToken } from './screens/IssueToken.tsx';
import { Queue } from './screens/Queue.tsx';
import { ScanVisit } from './screens/ScanVisit.tsx';
import { useIdleLock } from './useIdleLock.ts';

interface DeviceInfo {
  label: string;
  location: string;
  department: { id: string; name: string; kind: string };
  idleLockSeconds: number;
}

type Tab = 'issue' | 'scan' | 'queue';

/** Public queue boards open at /board/<departmentId>: no device pairing, no login. */
export function App() {
  const board = /^\/board\/([0-9a-f-]{36})$/i.exec(window.location.pathname);
  if (board) return <Board departmentId={board[1]!} />;
  return <StaffApp />;
}

function StaffApp() {
  const { t } = useTranslation();
  const [paired, setPaired] = useState(getDevice() !== null);
  const [device, setDevice] = useState<DeviceInfo | null>(null);
  const [session, setSessionState] = useState<Session | null>(null);
  const [signedOff, setSignedOff] = useState(false);
  const [tab, setTab] = useState<Tab>('scan');
  const [scanCode, setScanCode] = useState('');

  useEffect(() => {
    if (!paired) return;
    api<DeviceInfo>('GET', '/device').then(setDevice, () => setPaired(false));
  }, [paired]);

  const lock = useCallback(() => {
    setSession(null);
    setSessionState(null);
  }, []);
  useIdleLock(session !== null, session?.idleLockSeconds ?? 120, lock);

  const isCounter = device !== null && ['OPD', 'EMERGENCY'].includes(device.department.kind);
  const canIssue = session?.staff.loginRole === 'CLERK' && isCounter;

  useEffect(() => {
    if (!session) return;
    setTab(canIssue ? 'issue' : 'queue');
    api<{ clinicalSignoff: boolean }>('GET', '/auth/me').then(
      (m) => setSignedOff(m.clinicalSignoff),
      lock,
    );
  }, [session, canIssue, lock]);

  const tabs: Tab[] = canIssue ? ['issue', 'scan', 'queue'] : ['scan', 'queue'];

  return (
    <div className="min-h-screen pb-16">
      <div className="screen-only">
        <DraftBanner signedOff={signedOff} />
        <header className="flex flex-wrap items-center justify-between gap-2 border-b p-2">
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
          <>
            <nav className="flex flex-wrap items-center gap-2 border-b p-2">
              {tabs.map((x) => (
                <button
                  key={x}
                  onClick={() => setTab(x)}
                  aria-current={tab === x ? 'page' : undefined}
                  className={`rounded px-4 ${tab === x ? 'bg-gray-800 text-white' : 'border'}`}
                >
                  {t(`nav.${x}`)}
                </button>
              ))}
              <span className="ml-auto text-sm">
                {session.staff.name} · {session.staff.loginRole}
              </span>
              <button className="rounded border px-3" onClick={() => printRegion('form')}>
                {t('print.blankForm')}
              </button>
              <button className="rounded border px-3" onClick={lock} aria-label="lock">
                🔒
              </button>
            </nav>
            <main className="p-3">
              {tab === 'issue' && <IssueToken />}
              {tab === 'scan' && (
                <ScanVisit key={scanCode} initialCode={scanCode} role={session.staff.loginRole} />
              )}
              {tab === 'queue' && device && (
                <Queue
                  departmentId={device.department.id}
                  onOpen={(code) => {
                    setScanCode(code);
                    setTab('scan');
                  }}
                />
              )}
            </main>
          </>
        )}
        {/* Space reserved for "Report a problem" on every screen (arrives in M7). */}
        <footer className="fixed right-0 bottom-0 p-2">
          <button className="rounded border bg-white px-4 opacity-50" disabled>
            {t('error.reportProblem')}
          </button>
        </footer>
      </div>
      <div className="print-only print-form">
        {session?.staff.loginRole === 'CLERK' || !session ? (
          <CounterLogForm counter={device?.location ?? ''} />
        ) : (
          <TriageForm location={device?.location ?? ''} />
        )}
      </div>
    </div>
  );
}
