// Persona: everyone who sees a tier. Colour + icon + word + number, never colour alone
// (Principle 3, Section 9). Colours chosen for WCAG 2.2 AA text contrast.
import type { Tier } from '@hosp/shared/enums';
import { useTranslation } from 'react-i18next';
import { TIER_STYLE } from '../tierStyle.ts';

export function TierBadge({ tier, token }: { tier: Tier; token: number }) {
  const { t } = useTranslation();
  const s = TIER_STYLE[tier];
  return (
    <span className={`inline-flex items-center gap-2 rounded px-3 py-2 text-xl font-bold ${s.cls}`}>
      <span aria-hidden="true">{s.icon}</span>
      <span>{t(s.wordKey)}</span>
      <span>{token}</span>
    </span>
  );
}
