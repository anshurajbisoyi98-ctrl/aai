// Persona: rural caregiver (may not read; no smartphone). The 80 mm printed slip is their
// whole interface: big number, colour band + icon + word, QR, where to go, a short note in
// their own language. No name, no diagnosis, no reasons (Section 9).
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QR_PREFIX } from '@hosp/shared';
import type { Tier } from '@hosp/shared/enums';
import { TIER_STYLE } from '../tierStyle.ts';

export interface SlipVisit {
  tokenNumber: number;
  tokenCode: string;
  tokenDate: string;
  tier: Tier;
  department: { name: string };
  patientLanguage: string;
  helpline: string | null;
}

export function TokenSlip({ visit }: { visit: SlipVisit }) {
  const { i18n } = useTranslation();
  const t = i18n.getFixedT(visit.patientLanguage);
  const [qr, setQr] = useState('');
  useEffect(() => {
    // The QR carries only the opaque token code (Principle 8).
    void QRCode.toString(`${QR_PREFIX}${visit.tokenCode}`, {
      type: 'svg',
      margin: 1,
      errorCorrectionLevel: 'M',
    }).then(setQr);
  }, [visit.tokenCode]);
  const s = TIER_STYLE[visit.tier];

  return (
    <article
      className="slip mx-auto w-[80mm] border p-2 text-black"
      data-testid="token-slip"
      lang={visit.patientLanguage}
    >
      <div className={`flex items-center justify-center gap-2 py-2 text-2xl font-bold ${s.cls}`}>
        <span aria-hidden="true">{s.icon}</span>
        <span>{t(s.wordKey)}</span>
      </div>
      <p className="mt-1 text-center text-sm">{t('slip.token')}</p>
      <p className="text-center text-7xl leading-none font-black" data-testid="slip-token-number">
        {visit.tokenNumber}
      </p>
      <div className="mx-auto mt-2 w-40" dangerouslySetInnerHTML={{ __html: qr }} />
      <p className="text-center font-mono text-sm tracking-widest">{visit.tokenCode}</p>
      <p className="mt-2 text-center text-lg font-semibold">
        {t('slip.goTo')}: {visit.department.name}
      </p>
      <p className="mt-2 text-center">{t('slip.note')}</p>
      {visit.helpline && (
        <p className="mt-1 text-center font-semibold">
          {t('slip.helpline')}: {visit.helpline}
        </p>
      )}
      <p className="mt-1 text-center text-xs">{visit.tokenDate}</p>
    </article>
  );
}
