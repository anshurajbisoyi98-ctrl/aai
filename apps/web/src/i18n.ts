import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { LANGUAGES, strings, type Language } from '@hosp/shared/i18n';

const resources = {
  en: { translation: strings.en },
  hi: { translation: strings.hi },
  or: { translation: strings.or },
} satisfies Record<Language, { translation: Record<string, string> }>;

const saved = localStorage.getItem('hta.lang');
const initial: Language = (LANGUAGES as readonly string[]).includes(saved ?? '')
  ? (saved as Language)
  : 'or';

void i18n.use(initReactI18next).init({
  resources,
  lng: initial,
  fallbackLng: 'en',
  // Keys contain dots; don't treat them as nesting.
  keySeparator: false,
  interpolation: { escapeValue: false },
});

export function setLanguage(lang: Language) {
  localStorage.setItem('hta.lang', lang);
  void i18n.changeLanguage(lang);
}

export default i18n;
