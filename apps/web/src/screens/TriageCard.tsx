// Persona: triage nurse — 30–90 seconds per patient, no time to read folders.
// One screen: red flags first, the record pre-filled, then vitals and the 60-second sign check.
// Tap budget (Section 9): normal findings in <= 12 interactions.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Tier } from '@hosp/shared/enums';
import { api, ApiError } from '../api.ts';
import { TierBadge } from '../components/TierBadge.tsx';

interface Card {
  visit: {
    id: string;
    tokenNumber: number;
    tokenCode: string;
    tier: Tier;
    tierReasons: string[];
    department: { kind: string };
  };
  patient: { name: string; uhid: string | null; sex: string; age: number };
  record: {
    activeCancerTreatment: boolean;
    postOp: boolean;
    organFailure: boolean;
    referrals: { kind: string; fromDepartment: string | null; note: string }[];
    labs: { code: string; value: number; hoursAgo: number }[];
  };
  redFlags: string[];
}

interface Result {
  assessment: {
    news2: { total: number };
    score: number;
    tier: Tier;
    reasons: string[];
    painCheckRequired: boolean;
  };
  keptHigherTier: boolean;
  prompts: string[];
  visit: { tier: Tier; tokenNumber: number; tierReasons: string[] };
}

const SIGNS = [
  'rigidityOrDistension',
  'persistentVomiting',
  'alteredMental',
  'activeBleeding',
] as const;
const NUMERIC = [
  ['rr', 'triage.rr', 'numeric'],
  ['spo2', 'triage.spo2', 'numeric'],
  ['sbp', 'triage.sbp', 'numeric'],
  ['hr', 'triage.hr', 'numeric'],
  ['tempC', 'triage.temp', 'decimal'],
] as const;

export function TriageCard({
  visitId,
  onDone,
}: {
  visitId: string;
  onDone: (code: string) => void;
}) {
  const { t } = useTranslation();
  const [card, setCard] = useState<Card | null>(null);
  const [v, setV] = useState({ rr: '', spo2: '', sbp: '', hr: '', tempC: '' });
  const [onOxygen, setOnOxygen] = useState(false);
  const [scale2, setScale2] = useState(false);
  const [consciousness, setConsciousness] = useState('A');
  const [signs, setSigns] = useState<Record<(typeof SIGNS)[number], boolean>>({
    rigidityOrDistension: false,
    persistentVomiting: false,
    alteredMental: false,
    activeBleeding: false,
  });
  const [pain, setPain] = useState('');
  const [painVerified, setPainVerified] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Card>('GET', `/visits/${visitId}/triage-card`).then(setCard, (e: unknown) =>
      setError(e instanceof ApiError ? e.hint : String(e)),
    );
  }, [visitId]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      setResult(
        await api<Result>('POST', `/visits/${visitId}/triage`, {
          vitals: {
            rr: Number(v.rr),
            spo2: Number(v.spo2),
            spo2Scale: scale2 ? 2 : 1,
            onOxygen,
            sbp: Number(v.sbp),
            hr: Number(v.hr),
            consciousness,
            tempC: Number(v.tempC),
          },
          signs,
          selfReportedPain: pain === '' ? undefined : Number(pain),
          painVerifiedByNurse: painVerified,
        }),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.hint : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (!card) return error ? <p role="alert">{error}</p> : null;

  if (result) {
    const a = result.assessment;
    return (
      <section className="flex flex-col gap-3" data-testid="triage-result">
        <h2 className="text-xl font-bold">{t('triage.done')}</h2>
        <TierBadge tier={result.visit.tier} token={result.visit.tokenNumber} />
        <p>
          {t('triage.news2')}: <strong data-testid="news2">{a.news2.total}</strong> ·{' '}
          {t('triage.score')}: <strong data-testid="score">{a.score}</strong>
        </p>
        <ul className="list-disc pl-6" data-testid="result-reasons">
          {result.visit.tierReasons.map((r) => (
            <li key={r}>{t(`reason.${r}`)}</li>
          ))}
        </ul>
        {result.prompts.includes('SEND_TO_EMERGENCY') && (
          <p role="alert" className="rounded bg-red-700 p-2 font-bold text-white">
            {t('prompt.SEND_TO_EMERGENCY')}
          </p>
        )}
        <button
          className="self-start rounded bg-gray-900 px-6 text-white"
          onClick={() => onDone(card.visit.tokenCode)}
          autoFocus
        >
          {t('triage.back')}
        </button>
      </section>
    );
  }

  const r = card.record;
  return (
    <form onSubmit={submit} className="flex flex-col gap-3" data-testid="triage-card">
      {/* Red flags first: the thing the origin case's triage missed. */}
      {card.redFlags.length > 0 ? (
        <section role="alert" className="rounded bg-red-700 p-3 text-white" data-testid="red-flags">
          <h2 className="font-bold">⏫ {t('triage.redFlags')}</h2>
          <ul className="list-disc pl-6">
            {card.redFlags.map((f) => (
              <li key={f}>{t(`reason.${f}`)}</li>
            ))}
          </ul>
        </section>
      ) : (
        <p className="rounded border p-2">{t('triage.noRedFlags')}</p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <TierBadge tier={card.visit.tier} token={card.visit.tokenNumber} />
        <span>
          {card.patient.name} · {card.patient.uhid ?? '—'} · {t('triage.age')} {card.patient.age} ·{' '}
          {card.patient.sex}
        </span>
      </div>
      <ul className="flex flex-wrap gap-2 text-sm" data-testid="record">
        {r.activeCancerTreatment && (
          <li className="rounded bg-gray-200 px-2">{t('triage.cancer')}</li>
        )}
        {r.postOp && <li className="rounded bg-gray-200 px-2">{t('triage.postOp')}</li>}
        {r.organFailure && <li className="rounded bg-gray-200 px-2">{t('triage.organFailure')}</li>}
        {r.referrals.map((x, i) => (
          <li key={i} className="rounded bg-gray-200 px-2">
            {t('triage.referral')}: {x.fromDepartment} — {x.note}
          </li>
        ))}
        {r.labs.length === 0 ? (
          <li>{t('triage.noLabs')}</li>
        ) : (
          r.labs.map((l) => (
            <li key={l.code} className="rounded bg-gray-200 px-2">
              {l.code === 'NA' ? 'Na⁺' : 'Lactate'} {l.value} ({l.hoursAgo} {t('triage.hoursAgo')})
            </li>
          ))
        )}
      </ul>

      <fieldset className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {NUMERIC.map(([key, label, mode]) => (
          <label key={key} className="flex flex-col">
            {t(label)}
            <input
              className="rounded border px-2 text-xl"
              inputMode={mode}
              required
              value={v[key]}
              onChange={(e) => setV({ ...v, [key]: e.target.value })}
            />
          </label>
        ))}
        <label className="flex flex-col">
          {t('triage.consciousness')}
          <select
            className="rounded border px-2 text-xl"
            value={consciousness}
            onChange={(e) => setConsciousness(e.target.value)}
          >
            {['A', 'C', 'V', 'P', 'U'].map((c) => (
              <option key={c} value={c}>
                {t(`consciousness.${c}`)}
              </option>
            ))}
          </select>
        </label>
      </fieldset>
      <div className="flex flex-wrap gap-4">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className="h-8 w-8"
            checked={onOxygen}
            onChange={(e) => setOnOxygen(e.target.checked)}
          />
          {t('triage.onOxygen')}
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-6 w-6"
            checked={scale2}
            onChange={(e) => setScale2(e.target.checked)}
          />
          {t('triage.scale2')}
        </label>
      </div>

      <fieldset className="flex flex-col gap-1">
        <legend className="font-semibold">{t('triage.signs')}</legend>
        {SIGNS.map((s) => (
          <label key={s} className="flex items-center gap-3 text-lg">
            <input
              type="checkbox"
              className="h-8 w-8"
              checked={signs[s]}
              onChange={(e) => setSigns({ ...signs, [s]: e.target.checked })}
            />
            {t(`sign.${s}`)}
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col">
          {t('triage.pain')}
          <input
            className="w-24 rounded border px-2 text-xl"
            inputMode="numeric"
            pattern="\d|10"
            value={pain}
            onChange={(e) => setPain(e.target.value)}
          />
        </label>
        {pain !== '' && (
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              className="h-8 w-8"
              checked={painVerified}
              onChange={(e) => setPainVerified(e.target.checked)}
            />
            {t('triage.painVerified')}
          </label>
        )}
      </div>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      <button className="rounded bg-gray-900 text-xl text-white" disabled={busy}>
        {t('triage.submit')}
      </button>
    </form>
  );
}
