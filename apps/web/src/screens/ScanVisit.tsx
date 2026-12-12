// Persona: any counter (registration, triage, doctor, lab). Scan the slip's QR to see the
// visit and move it on, so the patient is never re-registered (P-02). Works with USB
// "keyboard" scanners (type + Enter), the device camera where the browser supports it,
// or the code typed by hand from the slip.
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, ApiError } from '../api.ts';
import { TierBadge } from '../components/TierBadge.tsx';
import type { Tier } from '@hosp/shared/enums';
import { TriageCard } from './TriageCard.tsx';

interface Detail {
  visit: {
    id: string;
    tokenNumber: number;
    tier: Tier;
    state: string;
    tierReasons: string[];
    sendToNurseReasons: string[];
    department: { name: string; kind: string };
  };
  patient: { name: string; uhid: string | null; yearOfBirth: number; sex: string };
  events: { toState: string; at: string; reason: string | null; actorRole: string | null }[];
  allowedTransitions: string[];
}

const NEEDS_REASON = ['AWAITING_TRIAGE', 'LEFT_WITHOUT_BEING_SEEN'];
const CLINICAL = ['TRIAGE_NURSE', 'NURSE', 'DOCTOR'];
const CLOSED = ['CLOSED', 'LEFT_WITHOUT_BEING_SEEN', 'TRANSFERRED_TO_EMERGENCY'];

declare global {
  interface Window {
    BarcodeDetector?: new (o: { formats: string[] }) => {
      detect(s: CanvasImageSource): Promise<{ rawValue: string }[]>;
    };
  }
}

export function ScanVisit({ initialCode = '', role }: { initialCode?: string; role: string }) {
  const { t, i18n } = useTranslation();
  // Event reasons are either rule codes (shown in plain words) or free text typed by staff.
  const reasonText = (r: string) =>
    r
      .split(',')
      .map((x) =>
        i18n.exists(`nurseReason.${x}`)
          ? t(`nurseReason.${x}`)
          : x === 'RECORD_GREEN'
            ? t('tier.GREEN')
            : x,
      )
      .join(', ');
  const [code, setCode] = useState(initialCode);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [camera, setCamera] = useState(false);
  const [triaging, setTriaging] = useState(false);
  const [newTier, setNewTier] = useState<Tier | ''>('');
  const [notice, setNotice] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  async function open(raw: string) {
    setError(null);
    setDetail(null);
    try {
      setDetail(await api<Detail>('GET', `/visits/by-token/${encodeURIComponent(raw.trim())}`));
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 404
          ? t('scan.notFound')
          : e instanceof ApiError
            ? e.hint
            : String(e),
      );
    }
  }

  useEffect(() => {
    if (initialCode) void open(initialCode);
  }, [initialCode]);

  useEffect(() => {
    if (!camera || !window.BarcodeDetector) return;
    const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
    let stream: MediaStream | null = null;
    let stop = false;
    void (async () => {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      const video = videoRef.current!;
      video.srcObject = stream;
      await video.play();
      while (!stop) {
        const found = await detector.detect(video).catch(() => []);
        if (found[0]) {
          setCamera(false);
          setCode(found[0].rawValue);
          void open(found[0].rawValue);
          return;
        }
        await new Promise((r) => setTimeout(r, 250));
      }
    })();
    return () => {
      stop = true;
      stream?.getTracks().forEach((tr) => tr.stop());
    };
  }, [camera]);

  async function act(path: string, body: object, done?: string) {
    if (!detail) return;
    setError(null);
    try {
      setDetail(await api<Detail>('POST', `/visits/${detail.visit.id}/${path}`, body));
      setReason('');
      setNewTier('');
      setNotice(done ?? null);
    } catch (e) {
      setError(e instanceof ApiError ? e.hint : String(e));
    }
  }

  async function move(toState: string) {
    if (!detail) return;
    setError(null);
    try {
      setDetail(
        await api<Detail>('POST', `/visits/${detail.visit.id}/transition`, {
          toState,
          reason: reason.trim() || undefined,
        }),
      );
      setReason('');
    } catch (e) {
      setError(e instanceof ApiError ? e.hint : String(e));
    }
  }

  if (triaging && detail) {
    return (
      <TriageCard
        visitId={detail.visit.id}
        onDone={(c) => {
          setTriaging(false);
          void open(c);
        }}
      />
    );
  }

  const clinical = CLINICAL.includes(role);
  const open_ = detail !== null && !CLOSED.includes(detail.visit.state);

  return (
    <div className="flex flex-col gap-3">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void open(code);
        }}
      >
        <input
          aria-label={t('scan.prompt')}
          placeholder={t('scan.prompt')}
          className="flex-1 rounded border px-3 font-mono text-xl uppercase"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoFocus
          required
        />
        <button className="rounded bg-gray-800 px-6 text-white">{t('scan.find')}</button>
        {window.BarcodeDetector && (
          <button
            type="button"
            className="rounded border px-4"
            onClick={() => setCamera((c) => !c)}
            aria-label="camera"
          >
            📷
          </button>
        )}
      </form>
      {camera && <video ref={videoRef} className="max-h-64" muted playsInline />}
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {detail && (
        <section className="flex flex-col gap-2 rounded border p-3" data-testid="visit-detail">
          <div className="flex flex-wrap items-center gap-3">
            <TierBadge tier={detail.visit.tier} token={detail.visit.tokenNumber} />
            <span className="text-lg font-semibold">{t(`state.${detail.visit.state}`)}</span>
            <span>{detail.visit.department.name}</span>
          </div>
          <p>
            {detail.patient.name} · {detail.patient.uhid ?? '—'} · {detail.patient.yearOfBirth} ·{' '}
            {detail.patient.sex}
          </p>
          {detail.visit.tierReasons.length > 0 && (
            <ul className="list-disc pl-6">
              {detail.visit.tierReasons.map((r) => (
                <li key={r}>{t(`reason.${r}`)}</li>
              ))}
            </ul>
          )}
          {(open_ || detail.allowedTransitions.some((s) => NEEDS_REASON.includes(s))) && (
            <label className="flex flex-col">
              {t('scan.reason')}
              <input
                className="rounded border px-2"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={300}
              />
            </label>
          )}
          {notice && (
            <p role="status" className="rounded bg-blue-100 p-2 font-semibold">
              {notice}
            </p>
          )}
          {open_ && (
            <div className="flex flex-wrap gap-2">
              {clinical && (
                <button
                  className="rounded bg-gray-900 px-6 text-white"
                  onClick={() => setTriaging(true)}
                >
                  🩺 {t('triage.open')}
                </button>
              )}
              {detail.visit.department.kind === 'OPD' && (
                <button
                  className={`rounded px-6 ${detail.visit.tier === 'RED' ? 'bg-red-700 font-bold text-white' : 'border-2 border-red-700'}`}
                  onClick={() =>
                    void act(
                      'send-to-emergency',
                      { reason: reason.trim() || undefined },
                      t('transfer.done'),
                    )
                  }
                  disabled={detail.visit.tier !== 'RED' && reason.trim() === ''}
                >
                  🚑 {t('transfer.button')}
                </button>
              )}
            </div>
          )}
          {open_ && clinical && (
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex flex-col">
                {t('tierChange.title')}
                <select
                  className="rounded border px-2"
                  value={newTier}
                  onChange={(e) => setNewTier(e.target.value as Tier | '')}
                >
                  <option value="">—</option>
                  {(['RED', 'AMBER', 'GREEN'] as const)
                    .filter((x) => x !== detail.visit.tier)
                    .map((x) => (
                      <option key={x} value={x}>
                        {t(`tier.${x}`)}
                      </option>
                    ))}
                </select>
              </label>
              {newTier !== '' && (
                <button
                  className="rounded border-2 border-gray-800 px-4"
                  onClick={() =>
                    void act('tier', { tier: newTier, reason: reason.trim() || undefined })
                  }
                >
                  {t('tierChange.confirm')}
                </button>
              )}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {detail.allowedTransitions.map((s) => (
              <button
                key={s}
                className="rounded border-2 border-gray-800 px-4"
                onClick={() => void move(s)}
                disabled={NEEDS_REASON.includes(s) && reason.trim() === ''}
              >
                → {t(`state.${s}`)}
              </button>
            ))}
          </div>
          <details>
            <summary>{t('scan.history')}</summary>
            <ol className="pl-4 text-sm">
              {detail.events.map((e, i) => (
                <li key={i}>
                  {new Date(e.at).toLocaleTimeString('en-IN', {
                    timeZone: 'Asia/Kolkata',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}{' '}
                  · {t(`state.${e.toState}`)} {e.actorRole ? `· ${e.actorRole}` : ''}{' '}
                  {e.reason ? `· ${reasonText(e.reason)}` : ''}
                </li>
              ))}
            </ol>
          </details>
        </section>
      )}
    </div>
  );
}
