import type { Tier } from '@hosp/shared/enums';

/**
 * Tier display (Principle 3, Section 9): colour band + icon + word + number, always
 * together, never colour alone. Icons: RED double chevron, AMBER single chevron, GREEN circle.
 */
export const TIER_STYLE: Record<Tier, { cls: string; icon: string; wordKey: `tier.${Tier}` }> = {
  RED: { cls: 'bg-red-700 text-white', icon: '⏫', wordKey: 'tier.RED' },
  AMBER: { cls: 'bg-amber-400 text-black', icon: '🔼', wordKey: 'tier.AMBER' },
  GREEN: { cls: 'bg-green-700 text-white', icon: '●', wordKey: 'tier.GREEN' },
};
