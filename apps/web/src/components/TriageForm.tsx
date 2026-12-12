// Persona: triage nurse during a network outage. Same fields as the triage card
// (Principle 1), plus the NEWS2 chart so the score can be worked out on paper.
import { useTranslation } from 'react-i18next';

const NEWS2_ROWS = [
  ['Breaths / min', '≤8 →3', '9–11 →1', '12–20 →0', '21–24 →2', '≥25 →3'],
  ['SpO₂ % (scale 1)', '≤91 →3', '92–93 →2', '94–95 →1', '≥96 →0', ''],
  ['Oxygen', 'on O₂ →2', 'air →0', '', '', ''],
  ['Systolic BP', '≤90 →3', '91–100 →2', '101–110 →1', '111–219 →0', '≥220 →3'],
  ['Pulse / min', '≤40 →3', '41–50 →1', '51–90 →0', '91–110 →1', '111–130 →2 · ≥131 →3'],
  ['Consciousness', 'Alert →0', 'New confusion, V, P, U →3', '', '', ''],
  ['Temperature °C', '≤35.0 →3', '35.1–36.0 →1', '36.1–38.0 →0', '38.1–39.0 →1', '≥39.1 →2'],
];

export function TriageForm({ location }: { location: string }) {
  const { t } = useTranslation();
  const line = (label: string) => (
    <p key={label} className="border-b py-1">
      {label}: ______________________
    </p>
  );
  return (
    <section className="blank-form p-4 text-sm text-black">
      <h1 className="text-xl font-bold">{t('form.triage')}</h1>
      <p>{location} · Date/time: ____________ · Token: ______ · UHID: ____________</p>
      <p className="font-semibold">{t('form.triageNote')}</p>
      <div className="mt-2 grid grid-cols-2 gap-x-6">
        <div>
          <p className="font-semibold">Red flags already known (tick)</p>
          <p>
            ☐ SOS / admission referral ☐ Na⁺ &lt; 125 ☐ Lactate &gt; 4.0 ☐ Cancer treatment ☐
            Operation &lt; 30 days
          </p>
          {[
            'RR',
            'SpO₂ %',
            'On oxygen Y/N',
            'Systolic BP',
            'Pulse',
            'Consciousness (A C V P U)',
            'Temp °C',
          ].map(line)}
          <p className="mt-1 font-semibold">Signs seen now (tick)</p>
          <p>☐ Hard or swollen abdomen ☐ Keeps vomiting ☐ Confused or drowsy ☐ Bleeding now</p>
          {line('Pain 0–10 (patient says)')}
          {line('NEWS2 total')}
          <p className="mt-1">Tier: ☐ RED ⏫ ☐ AMBER 🔼 ☐ GREEN ● · Triage lead told at: ______</p>
          {line('Nurse name and signature')}
        </div>
        <table className="border-collapse">
          <tbody>
            {NEWS2_ROWS.map((r) => (
              <tr key={r[0]}>
                {r.map((c, i) => (
                  <td key={i} className="border px-1">
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
