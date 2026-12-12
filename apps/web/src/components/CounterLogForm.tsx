// Persona: registration clerk during a network outage. The paper equivalent of issuing a
// token (Principle 1; blueprint P-02 fallback): write the token number on the OPD card and
// log it here, then back-enter when the network returns. Same fields as the screen.
import { useTranslation } from 'react-i18next';

export function CounterLogForm({ counter }: { counter: string }) {
  const { t } = useTranslation();
  const cols = [
    'Time',
    'Token no.',
    'UHID / phone',
    'Year of birth',
    'Sex',
    'Looks unwell ☐',
    'Consent ☐ given ☐ pending',
    'Clerk',
  ];
  return (
    <section className="blank-form p-4 text-black">
      <h1 className="text-xl font-bold">{t('form.counterLog')}</h1>
      <p>{counter} · Date: ____________ · Token numbers from: ______ to: ______</p>
      <p className="text-sm">{t('form.counterLogNote')}</p>
      <table className="mt-2 w-full border-collapse text-sm">
        <thead>
          <tr>
            {cols.map((c) => (
              <th key={c} className="border px-1 text-left">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: 25 }, (_, i) => (
            <tr key={i} className="h-8">
              {cols.map((c) => (
                <td key={c} className="border" />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
