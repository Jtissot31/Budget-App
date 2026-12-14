/**
 * Dictée vocale en conversation : quand un champ essentiel manque, l'app pose une
 * question courte, écoute la réponse et la fusionne avec la phrase d'origine.
 *
 * Ordre : montant → commerce → compte (seulement s'il y a plus d'un compte).
 * Chaque champ n'est demandé qu'une fois : « je sais pas » passe au suivant.
 *
 * Test : npx --yes tsx --tsconfig tsconfig.json lib/voiceFollowUp.test.ts
 */

import {
  parseSpokenTransaction,
  resolveSpokenAccount,
  type ParsedSpokenTransaction,
  type SpokenTransactionContext,
} from './parseSpokenTransaction';

export type VoiceQuestionField = 'amount' | 'merchant' | 'account';

export type VoiceQuestion = {
  field: VoiceQuestionField;
  /** Lu à voix haute et affiché en titre. */
  prompt: string;
  /** Petit exemple sous la question. */
  hint: string;
};

/** Réponse au champ compte, gardée à part : « Desjardins » seul n'a pas de mot-clé « carte ». */
export type VoiceAccountOverride = { accountId: string; accountLabel: string | null };

const MERCHANT_LEAD_RE = /^\s*(chez|au|aux|à|a|dans)\b/i;

/** Fusionne la réponse dans la phrase. Montant et commerce passent devant la clause « avec ma carte… ». */
export function mergeVoiceAnswer(transcript: string, field: VoiceQuestionField, answer: string): string {
  const reply = answer.trim();
  if (!reply || field === 'account') return transcript;
  if (field === 'merchant') {
    const phrase = MERCHANT_LEAD_RE.test(reply) ? reply : `chez ${reply}`;
    return `${phrase} ${transcript}`.trim();
  }
  return `${reply} ${transcript}`.trim();
}

/** Phrase complète + compte répondu à part → brouillon final. */
export function parseVoiceConversation(
  transcript: string,
  context: SpokenTransactionContext,
  accountOverride: VoiceAccountOverride | null,
): ParsedSpokenTransaction {
  const parsed = parseSpokenTransaction(transcript, context);
  if (!accountOverride || parsed.accountId) return parsed;
  return {
    ...parsed,
    accountId: accountOverride.accountId,
    accountLabel: accountOverride.accountLabel,
    missing: parsed.missing.filter((field) => field !== 'account'),
  };
}

function fold(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Compte reconnu dans une réponse courte, ou null. */
export function accountFromAnswer(
  answer: string,
  context: SpokenTransactionContext,
): VoiceAccountOverride | null {
  const accounts = (context.accounts ?? []).filter((account) => !account.hidden);
  const { accountId, accountLabel } = resolveSpokenAccount(answer, accounts);
  if (accountId) return { accountId, accountLabel };

  // Réponse d'un mot (« la Desjardins ») : sous le seuil du parseur, mais sans ambiguïté si un seul compte la contient.
  const words = fold(answer).split(' ').filter((word) => word.length >= 3);
  const hits = accounts.filter((account) => {
    const haystack = ` ${fold([account.name, account.institution ?? '', account.last4 ?? ''].join(' '))} `;
    return words.some((word) => haystack.includes(` ${word} `));
  });
  return hits.length === 1 ? { accountId: hits[0].id, accountLabel: hits[0].name } : null;
}

/** Prochaine question à poser, ou null quand le brouillon est assez complet. */
export function nextVoiceQuestion(
  parsed: ParsedSpokenTransaction,
  context: SpokenTransactionContext,
  alreadyAsked: ReadonlySet<VoiceQuestionField>,
): VoiceQuestion | null {
  if (parsed.amount === null && !alreadyAsked.has('amount')) {
    return { field: 'amount', prompt: 'Combien ?', hint: 'Par ex. « 25 dollars »' };
  }
  if (!parsed.merchant && !alreadyAsked.has('merchant')) {
    return parsed.type === 'income'
      ? { field: 'merchant', prompt: 'Ça vient de qui ?', hint: 'Par ex. « mon employeur »' }
      : { field: 'merchant', prompt: 'C’était où ?', hint: 'Le nom du commerce' };
  }
  const accounts = (context.accounts ?? []).filter((account) => !account.hidden);
  if (!parsed.accountId && accounts.length > 1 && !alreadyAsked.has('account')) {
    const examples = accounts.slice(0, 2).map((account) => `« ${account.name} »`).join(' ou ');
    return { field: 'account', prompt: 'Avec quel compte ?', hint: `Par ex. ${examples}` };
  }
  return null;
}
