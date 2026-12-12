// Persona: triage nurse / doctor / clerk. Today's department queue in acuity order:
// RED, AMBER, GREEN; then priority score; then arrival. Token numbers, not names.
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Tier } from '@hosp/shared/enums';
import { api } from '../api.ts';
import { TierBadge } from '../components/TierBadge.tsx';

interface Row {
  id: string;
  tokenNumber: number;
  tokenCode: string;
  tier: Tier;
  triaged: boolean;
  state: string;
  waitingMinutes: number;
  sendToNurseReasons: string[];
}

export function Queue({
  departmentId,
  onOpen,
}: {
  departmentId: string;
  onOpen: (code: string) => void;
}) {
  const { t } = useTranslation();
  const [rows, setRows] = useState<Row[]>([]);
  const load = useCallback(
    (background: boolean) =>
      api<{ queue: Row[] }>('GET', `/queue/${departmentId}`, undefined, { background }).then((r) =>
        setRows(r.queue),
      ),
    [departmentId],
  );
  useEffect(() => {
    void load(false);
    // Polling is "background": it must not keep an idle shared device unlocked.
    const id = window.setInterval(() => void load(true).catch(() => undefined), 15_000);
    return () => window.clearInterval(id);
  }, [load]);

  if (rows.length === 0) return <p>{t('queue.empty')}</p>;
  return (
    <ol className="flex flex-col gap-1" data-testid="queue">
      {rows.map((r) => (
        <li key={r.id}>
          <button
            className="flex w-full flex-wrap items-center gap-3 rounded border p-2 text-left"
            onClick={() => onOpen(r.tokenCode)}
          >
            <TierBadge tier={r.tier} token={r.tokenNumber} />
            <span className="font-semibold">{t(`state.${r.state}`)}</span>
            <span>{r.waitingMinutes} min</span>
            {!r.triaged && r.state === 'AWAITING_TRIAGE' && (
              <span className="text-sm">
                ({r.sendToNurseReasons.map((x) => t(`nurseReason.${x}`)).join(', ')})
              </span>
            )}
          </button>
        </li>
      ))}
    </ol>
  );
}
