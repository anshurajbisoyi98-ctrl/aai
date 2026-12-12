// Persona: rural caregiver in the waiting hall — may not read, no smartphone.
// Token number + tier colour/icon/word + where + a neutral status. No names (Principle 8).
// Live: a socket ping triggers a refetch; polling covers bad networks (Section 6).
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { io } from 'socket.io-client';
import { LANGUAGES, strings } from '@hosp/shared';
import type { Tier } from '@hosp/shared/enums';
import { TierBadge } from '../components/TierBadge.tsx';

interface Entry {
  tokenNumber: number;
  tier: Tier;
  room: string;
  statusKey: string;
}

const POLL_MS = 20_000;

export function Board({ departmentId }: { departmentId: string }) {
  const { t } = useTranslation();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [name, setName] = useState('');
  const [offline, setOffline] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/public/board/${departmentId}`);
      if (!res.ok) throw new Error(String(res.status));
      const body = (await res.json()) as { department: { name: string }; entries: Entry[] };
      setEntries(body.entries);
      setName(body.department.name);
      setOffline(false);
    } catch {
      setOffline(true); // keep showing the last good board
    }
  }, [departmentId]);

  useEffect(() => {
    void load();
    const socket = io({ transports: ['websocket', 'polling'] });
    socket.on('connect', () => socket.emit('board:follow', departmentId));
    socket.on('department:changed', () => void load());
    const id = window.setInterval(() => void load(), POLL_MS);
    return () => {
      window.clearInterval(id);
      socket.disconnect();
    };
  }, [departmentId, load]);

  return (
    <div className="min-h-screen bg-black p-4 text-white" data-testid="board">
      <header className="flex items-baseline justify-between">
        <h1 className="text-4xl font-bold">
          {name} · {t('board.title')}
        </h1>
        {offline && <p className="text-amber-300">{t('board.offline')}</p>}
      </header>
      {/* Fairness text in all three languages: the hall is mixed. */}
      <ul className="my-4 text-2xl" data-testid="fairness">
        {LANGUAGES.map((l) => (
          <li key={l} lang={l}>
            {strings[l]['board.fairness']}
          </li>
        ))}
      </ul>
      {entries.length === 0 ? (
        <p className="text-3xl">{t('board.empty')}</p>
      ) : (
        <ol className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          {entries.map((e) => (
            <li
              key={e.tokenNumber}
              className="flex items-center gap-6 rounded bg-gray-900 p-4 text-3xl"
              data-testid="board-row"
            >
              <TierBadge tier={e.tier} token={e.tokenNumber} />
              <span className="flex-1">{e.room}</span>
              <span className="font-semibold">{t(`board.status.${e.statusKey}`)}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
