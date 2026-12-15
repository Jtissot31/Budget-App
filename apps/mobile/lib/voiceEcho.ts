/**
 * Filtre d'écho pour parler par-dessus l'assistant : pendant qu'il lit sa réponse, le micro
 * entend aussi sa voix. On compare ce qui est entendu aux mots de la réponse : si presque
 * tout en vient, c'est l'écho ; s'il y a des mots nouveaux, c'est la personne qui parle.
 *
 * Test : npx --yes tsx --tsconfig tsconfig.json lib/voiceEcho.test.ts
 */

function words(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

/** Mots entendus qui ne viennent pas de la réponse lue. */
function novelWords(heard: string, reply: string): string[] {
  const replyWords = new Set(words(reply));
  return words(heard).filter((word) => !replyWords.has(word));
}

/** Assez de mots nouveaux pour être sûr que c'est la personne, pas l'écho. */
export function isUserBargeIn(heard: string, reply: string): boolean {
  const all = words(heard);
  if (all.length === 0) return false;
  const novel = novelWords(heard, reply);
  return novel.length >= 2 && novel.length / all.length >= 0.4;
}

/**
 * Ce que la personne a vraiment dit : on retire les mots de tête qui viennent de la
 * réponse (l'écho capté avant qu'elle parle). Vide si tout était de l'écho.
 */
export function stripEcho(heard: string, reply: string): string {
  const replyWords = new Set(words(reply));
  const tokens = heard.trim().split(/\s+/).filter(Boolean);
  let start = 0;
  while (start < tokens.length) {
    const folded = words(tokens[start]);
    if (folded.length === 0 || folded.every((word) => replyWords.has(word))) start += 1;
    else break;
  }
  const rest = tokens.slice(start).join(' ');
  // Il reste surtout de l'écho (quelques mots communs) : on ignore.
  return novelWords(rest, reply).length === 0 ? '' : rest;
}
