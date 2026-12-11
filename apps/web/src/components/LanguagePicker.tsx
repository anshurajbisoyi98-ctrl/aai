import { LANGUAGES, type Language } from '@hosp/shared/i18n';
import { useTranslation } from 'react-i18next';
import { setLanguage } from '../i18n.ts';

const LABEL: Record<Language, string> = { or: 'ଓଡ଼ିଆ', hi: 'हिन्दी', en: 'English' };

export function LanguagePicker() {
  const { i18n } = useTranslation();
  return (
    <div className="no-print flex gap-2">
      {LANGUAGES.map((l) => (
        <button
          key={l}
          onClick={() => setLanguage(l)}
          aria-pressed={i18n.language === l}
          className={`rounded border px-3 ${i18n.language === l ? 'bg-gray-800 text-white' : 'bg-white'}`}
        >
          {LABEL[l]}
        </button>
      ))}
    </div>
  );
}
