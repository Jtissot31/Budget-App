/**
 * Vivid, distinct glyph colour per budget category (Budget list, « Où va ton argent »).
 * Common categories get a colour that means something; the rest get a stable one from
 * their name. Red is left out: it means « over budget » on these screens.
 *
 * Test : npx --yes tsx --tsconfig tsconfig.json lib/categoryVividColor.test.ts
 */

const PALETTE = [
  '#0A84FF', // blue
  '#30D158', // green
  '#FF9F0A', // orange
  '#BF5AF2', // purple
  '#FFD60A', // yellow
  '#64D2FF', // cyan
  '#FF375F', // pink
  '#5E5CE6', // indigo
  '#40C8E0', // teal
  '#AC8E68', // tan
] as const;

const KEYWORDS: { pattern: RegExp; color: string }[] = [
  { pattern: /transport|essence|auto|voiture|gas/, color: '#0A84FF' },
  { pattern: /epicerie|courses|marche/, color: '#30D158' },
  { pattern: /restaurant|cafe|resto/, color: '#FF9F0A' },
  { pattern: /loisir|divertissement|sortie/, color: '#BF5AF2' },
  { pattern: /facture|abonnement|telephone|internet/, color: '#FFD60A' },
  { pattern: /sante|pharmacie|medic/, color: '#FF375F' },
  { pattern: /logement|loyer|hypotheque|maison/, color: '#40C8E0' },
  { pattern: /shopping|vetement|magasin/, color: '#5E5CE6' },
  { pattern: /epargne|placement|investissement/, color: '#64D2FF' },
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
