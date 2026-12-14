/**
 * Vivid, distinct glyph colour per budget category (Budget list, « Où va ton argent »).
 * Common categories get a colour that means something; the rest get a stable one from
 * their name. One cool family (no red, orange or yellow): red means « over budget » here.
 *
 * Test : npx --yes tsx --tsconfig tsconfig.json lib/categoryVividColor.test.ts
 */

/** One analogous family — green → teal → blue → indigo — so slices sit together instead of clashing. */
const PALETTE = [
  '#30D158', // green
  '#34C7A0', // mint
  '#40C8E0', // teal
  '#64D2FF', // cyan
  '#4FA3FF', // sky
  '#0A84FF', // blue
  '#5E5CE6', // indigo
  '#7D7AFF', // periwinkle
] as const;

const KEYWORDS: { pattern: RegExp; color: string }[] = [
  { pattern: /epicerie|courses|marche/, color: '#30D158' },
  { pattern: /restaurant|cafe|resto/, color: '#34C7A0' },
  { pattern: /logement|loyer|hypotheque|maison/, color: '#40C8E0' },
  { pattern: /epargne|placement|investissement/, color: '#64D2FF' },
  { pattern: /facture|abonnement|telephone|internet/, color: '#4FA3FF' },
  { pattern: /transport|essence|auto|voiture|gas/, color: '#0A84FF' },
  { pattern: /loisir|divertissement|sortie/, color: '#5E5CE6' },
  { pattern: /sante|pharmacie|medic/, color: '#7D7AFF' },
  { pattern: /shopping|vetement|magasin/, color: '#34C7A0' },
];

function fold(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
}

export function categoryVividColor(name: string, id = ''): string {
  const folded = fold(name);
  const known = KEYWORDS.find((entry) => entry.pattern.test(folded));
  if (known) return known.color;
  let hash = 0;
  for (const char of `${id}:${folded}`) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return PALETTE[hash % PALETTE.length]!;
}
