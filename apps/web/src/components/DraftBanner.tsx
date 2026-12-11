// Persona: all staff. Shown on every staff screen until CLINICAL_SIGNOFF=true (Section 8).
import { useTranslation } from 'react-i18next';

export function DraftBanner({ signedOff }: { signedOff: boolean }) {
  const { t } = useTranslation();
  if (signedOff) return null;
  return (
    <div role="alert" className="bg-yellow-300 px-4 py-2 text-center font-bold text-black">
      ⚠ {t('banner.draft')}
    </div>
  );
}
