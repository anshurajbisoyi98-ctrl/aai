import { describe, expect, it } from 'vitest';
import { LANGUAGES, strings } from '@hosp/shared/i18n';
import { TIERS } from '@hosp/shared/enums';
import { TIER_STYLE } from '../src/tierStyle.ts';

describe('tier display is never colour alone', () => {
  it('each tier has a distinct icon and colour', () => {
    const icons = TIERS.map((t) => TIER_STYLE[t].icon);
    const colours = TIERS.map((t) => TIER_STYLE[t].cls);
    expect(new Set(icons).size).toBe(TIERS.length);
    expect(new Set(colours).size).toBe(TIERS.length);
  });

  it('each tier has a word in every language', () => {
    for (const lang of LANGUAGES) {
      for (const tier of TIERS) expect(strings[lang][TIER_STYLE[tier].wordKey]).toBeTruthy();
    }
  });
});
