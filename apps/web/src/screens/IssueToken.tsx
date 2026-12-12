// Persona: registration clerk — hundreds of patients a shift, legacy software.
// One primary action: find the patient, issue the token, print the slip.
// Tap budget (Section 9): <= 4 interactions after search — select, (consent), issue, print.
// The clerk records observations ("looks unwell"), never a tier.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, ApiError } from '../api.ts';
import { TierBadge } from '../components/TierBadge.tsx';
import { TokenSlip, type SlipVisit } from '../components/TokenSlip.tsx';
import { printRegion } from '../print.ts';

interface PatientHit {
  id: string;
  uhid: string | null;
  name: string;
  yearOfBirth: number;
  sex: string;
  phoneLast4: string | null;
  preferredLanguage: string;
  openTokenToday: number | null;
}

interface IssueResult {
  existing: boolean;
  prompts: string[];
  visit: SlipVisit & {
    id: string;
    state: string;
    tierReasons: string[];
    sendToNurseReasons: string[];
  };
}

export function IssueToken() {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<PatientHit[] | null>(null);
  const [selected, setSelected] = useState<PatientHit | null>(null);
  const [looksUnwell, setLooksUnwell] = useState(false);
  const [consentGiven, setConsentGiven] = useState(false);
  const [result, setResult] = useState<IssueResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [sent, setSent] = useState(false);

  async function sendToEmergency(visitId: string) {
    try {
      await api('POST', `/visits/${visitId}/send-to-emergency`, {});
      setSent(true);
    } catch (err) {
      fail(err);
    }
  }

  const fail = (e: unknown) =>
    setError(
      e instanceof ApiError ? (e.code === 'NETWORK' ? t('error.network') : e.hint) : String(e),
    );

  async function search(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSelected(null);
    setResult(null);
    try {
      const r = await api<{ patients: PatientHit[] }>(
        'GET',
        `/patients/search?q=${encodeURIComponent(q.trim())}`,
      );
      setHits(r.patients);
    } catch (err) {
      fail(err);
    }
  }

  async function issue() {
    if (!selected || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<IssueResult>('POST', '/visits', {
        patientId: selected.id,
        clerkLooksUnwell: looksUnwell,
        consent: consentGiven ? 'GIVEN' : 'PENDING',
      });
      setResult(r);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setQ('');
    setHits(null);
    setSelected(null);
    setLooksUnwell(false);
    setConsentGiven(false);
    setResult(null);
    setShowNew(false);
    setSent(false);
  }

  if (result) {
    const v = result.visit;
    return (
      <div className="flex flex-col gap-3" data-testid="issue-result">
        {result.existing && (
          <p role="status" className="rounded bg-blue-100 p-2 font-semibold">
            {t('clerk.existingVisit')}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <TierBadge tier={v.tier} token={v.tokenNumber} />
          <span className="text-lg">{t(`state.${v.state}`)}</span>
        </div>
        {v.tierReasons.length > 0 && (
          <ul className="list-disc pl-6" data-testid="tier-reasons">
            {v.tierReasons.map((r) => (
              <li key={r}>{t(`reason.${r}`)}</li>
            ))}
          </ul>
        )}
        {v.sendToNurseReasons.map((r) => (
          <p key={r} className="font-semibold">
            → {t(`nurseReason.${r}`)}
          </p>
        ))}
        {result.prompts.includes('SEND_TO_EMERGENCY') && (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-3 rounded bg-red-700 p-2 font-bold text-white"
          >
            <span>{t('prompt.SEND_TO_EMERGENCY')}</span>
            {sent ? (
              <span>✓ {t('transfer.done')}</span>
            ) : (
              <button
                className="rounded bg-white px-4 text-red-800"
                onClick={() => void sendToEmergency(v.id)}
              >
                🚑 {t('transfer.button')}
              </button>
            )}
          </div>
        )}
        {v.tier === 'GREEN' && v.sendToNurseReasons.length === 0 && (
          <p>{t('clerk.sendToNurseIfUnwell')}</p>
        )}
        <div className="flex gap-2">
          <button
            className="rounded bg-gray-900 px-6 text-xl text-white"
            onClick={() => printRegion('slip')}
            autoFocus
          >
            🖨 {t('clerk.print')}
          </button>
          <button className="rounded border px-6" onClick={reset}>
            {t('clerk.newPatient')} / {t('clerk.find')}
          </button>
        </div>
        <div className="screen-only">
          <TokenSlip visit={v} />
        </div>
        <div className="print-only print-slip">
          <TokenSlip visit={v} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <form onSubmit={search} className="flex gap-2">
        <input
          aria-label={t('clerk.search')}
          placeholder={t('clerk.search')}
          className="flex-1 rounded border px-3 text-xl"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoFocus
          minLength={3}
          required
        />
        <button className="rounded bg-gray-800 px-6 text-white">{t('clerk.find')}</button>
      </form>

      {hits !== null && hits.length === 0 && <p>{t('clerk.noResults')}</p>}
      {hits !== null && (
        <ul className="flex flex-col gap-1" aria-label="results">
          {hits.map((p) => (
            <li key={p.id}>
              <button
                className={`w-full rounded border p-2 text-left ${selected?.id === p.id ? 'border-4 border-blue-700' : ''}`}
                onClick={() => setSelected(p)}
                aria-pressed={selected?.id === p.id}
              >
                <span className="font-semibold">{p.name}</span> · {p.uhid ?? '—'} · {p.yearOfBirth}{' '}
                · {p.sex}
                {p.phoneLast4 && ` · …${p.phoneLast4}`}
                {p.openTokenToday !== null && (
                  <span className="ml-2 rounded bg-blue-100 px-2">#{p.openTokenToday}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}

      {selected && (
        <div className="flex flex-col gap-2 rounded border p-3">
          <label className="flex items-center gap-3 text-lg">
            <input
              type="checkbox"
              className="h-8 w-8"
              checked={looksUnwell}
              onChange={(e) => setLooksUnwell(e.target.checked)}
            />
            {t('clerk.looksUnwell')}
          </label>
          <label className="flex items-center gap-3 text-lg">
            <input
              type="checkbox"
              className="h-8 w-8"
              checked={consentGiven}
              onChange={(e) => setConsentGiven(e.target.checked)}
            />
            {t('clerk.consentGiven')}
          </label>
          <button
            className="rounded bg-gray-900 text-xl text-white"
            onClick={() => void issue()}
            disabled={busy}
          >
            {t('clerk.issue')}
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}

      <button className="self-start rounded border px-4" onClick={() => setShowNew((s) => !s)}>
        + {t('clerk.newPatient')}
      </button>
      {showNew && (
        <NewPatientForm
          onCreated={(p) => {
            setHits([p]);
            setSelected(p);
            setShowNew(false);
          }}
          onError={fail}
        />
      )}
    </div>
  );
}

function NewPatientForm({
  onCreated,
  onError,
}: {
  onCreated: (p: PatientHit) => void;
  onError: (e: unknown) => void;
}) {
  const { t } = useTranslation();
  const [f, setF] = useState({
    name: '',
    yearOfBirth: '',
    sex: 'F',
    phone: '',
    preferredLanguage: 'or',
  });
  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      const r = await api<{ patient: PatientHit }>('POST', '/patients', {
        name: f.name,
        yearOfBirth: Number(f.yearOfBirth),
        sex: f.sex,
        phone: f.phone || undefined,
        preferredLanguage: f.preferredLanguage,
      });
      onCreated(r.patient);
    } catch (err) {
      onError(err);
    }
  }
  return (
    <form onSubmit={save} className="grid max-w-xl grid-cols-2 gap-2 rounded border p-3">
      <label className="col-span-2 flex flex-col">
        {t('clerk.name')}
        <input
          className="rounded border px-2"
          value={f.name}
          onChange={(e) => setF({ ...f, name: e.target.value })}
          required
        />
      </label>
      <label className="flex flex-col">
        {t('clerk.yearOfBirth')}
        <input
          className="rounded border px-2"
          inputMode="numeric"
          pattern="\d{4}"
          value={f.yearOfBirth}
          onChange={(e) => setF({ ...f, yearOfBirth: e.target.value })}
          required
        />
      </label>
      <label className="flex flex-col">
        {t('clerk.sex')}
        <select
          className="rounded border px-2"
          value={f.sex}
          onChange={(e) => setF({ ...f, sex: e.target.value })}
        >
          <option value="F">F</option>
          <option value="M">M</option>
          <option value="O">O</option>
        </select>
      </label>
      <label className="flex flex-col">
        {t('clerk.phone')}
        <input
          className="rounded border px-2"
          inputMode="numeric"
          pattern="\d{10}"
          value={f.phone}
          onChange={(e) => setF({ ...f, phone: e.target.value })}
        />
      </label>
      <label className="flex flex-col">
        {t('clerk.language')}
        <select
          className="rounded border px-2"
          value={f.preferredLanguage}
          onChange={(e) => setF({ ...f, preferredLanguage: e.target.value })}
        >
          <option value="or">ଓଡ଼ିଆ</option>
          <option value="hi">हिन्दी</option>
          <option value="en">English</option>
        </select>
      </label>
      <button className="col-span-2 rounded bg-gray-800 text-white">{t('clerk.save')}</button>
    </form>
  );
}
