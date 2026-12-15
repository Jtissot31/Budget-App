/**
 * Dictée vocale en conversation : quand un champ essentiel manque, l'app pose une
 * question courte, écoute la réponse et la fusionne avec la phrase d'origine.
 *
 * Ordre : montant → commerce → compte (seulement s'il y a plus d'un compte).
 * Chaque champ n'est demandé qu'une fois : « je sais pas » passe au suivant.
 * Les questions reprennent ce qui a déjà été dit (« Combien t'as payé chez IGA ? »), et la
 * mémoire des transactions passées remplit la catégorie habituelle d'un commerce.
 *
 * Test : npx --yes tsx --tsconfig tsconfig.json lib/voiceFollowUp.test.ts
 */

import {
  parseSpokenTransaction,
  resolveSpokenAccount,
  type ParsedSpokenTransaction,
  type SpokenTransactionContext,
} from './parseSpokenTransaction';
import type { AccountKind, Transaction } from '@/types';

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

/** Commerce (normalisé) → catégorie de la dernière dépense faite là. */
export type VoiceMemory = ReadonlyMap<string, string>;

/** Mémoire des habitudes, à partir des transactions passées (la plus récente gagne). */
export function buildVoiceMemory(
  transactions: readonly Pick<Transaction, 'label' | 'type' | 'categoryId' | 'date'>[],
): VoiceMemory {
  const memory = new Map<string, string>();
  const expenses = transactions
    .filter((tx) => tx.type === 'expense' && tx.categoryId && tx.label.trim())
    .sort((a, b) => a.date.localeCompare(b.date));
  for (const tx of expenses) memory.set(fold(tx.label), tx.categoryId);
  return memory;
}

/** Phrase complète + compte répondu à part (+ habitudes) → brouillon final. */
export function parseVoiceConversation(
  transcript: string,
  context: SpokenTransactionContext,
  accountOverride: VoiceAccountOverride | null,
  memory?: VoiceMemory,
): ParsedSpokenTransaction {
  const parsed = withRememberedCategory(parseSpokenTransaction(transcript, context), memory);
  if (!accountOverride || parsed.accountId) return parsed;
  return {
    ...parsed,
    accountId: accountOverride.accountId,
    accountLabel: accountOverride.accountLabel,
    missing: parsed.missing.filter((field) => field !== 'account'),
  };
}

/** Pas de catégorie dite, mais ce commerce en a une habituelle : on la reprend. */
function withRememberedCategory(parsed: ParsedSpokenTransaction, memory?: VoiceMemory): ParsedSpokenTransaction {
  if (!memory || parsed.type !== 'expense' || parsed.categoryId || !parsed.merchant) return parsed;
  const categoryId = memory.get(fold(parsed.merchant));
  if (!categoryId) return parsed;
  return { ...parsed, categoryId, missing: parsed.missing.filter((field) => field !== 'category') };
}

/** « oui », « ouais », « vas-y », « c'est bon »… (un « non » l'emporte). */
export function isVoiceYes(answer: string): boolean {
  const text = ` ${fold(answer)} `;
  if (/ (non|nope|annule|attends|pas) /.test(text)) return false;
  return / (oui|ouais|ouai|yes|ok|okay|vas y|go|parfait|c est bon|cest bon|ajoute|ajoute la|ajoute le|confirme|exact|correct|d accord|daccord) /.test(text);
}

/** Montant tel qu'on le dit : « 25 $ », « 12,50 $ ». */
export function spokenAmount(amount: number): string {
  const abs = Math.abs(amount);
  const text = Number.isInteger(abs) ? String(abs) : abs.toFixed(2).replace('.', ',');
  return `${text} $`;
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

const ACCOUNT_KIND_QUESTION: Record<AccountKind, string> = {
  credit: 'Quelle carte de crédit',
  checking: 'Quel compte chèque',
  savings: 'Quel compte épargne',
  cash: 'Quel compte comptant',
};

/** Prochaine question à poser, ou null quand le brouillon est assez complet. */
export function nextVoiceQuestion(
  parsed: ParsedSpokenTransaction,
  context: SpokenTransactionContext,
  alreadyAsked: ReadonlySet<VoiceQuestionField>,
): VoiceQuestion | null {
  const income = parsed.type === 'income';
  const amount = parsed.amount !== null ? spokenAmount(parsed.amount) : null;

  if (parsed.amount === null && !alreadyAsked.has('amount')) {
    const prompt = parsed.merchant
      ? income
        ? `Combien t’as reçu de ${parsed.merchant} ?`
        : `Combien t’as payé chez ${parsed.merchant} ?`
      : income
        ? 'Super ! C’était combien ?'
        : 'OK ! Ça a coûté combien ?';
    return { field: 'amount', prompt, hint: 'Par ex. « 25 dollars »' };
  }
  if (!parsed.merchant && !alreadyAsked.has('merchant')) {
    if (income) {
      return {
        field: 'merchant',
        prompt: amount ? `${amount}, noté. Ça vient de qui ?` : 'Ça vient de qui ?',
        hint: 'Par ex. « mon employeur »',
      };
    }
    return {
      field: 'merchant',
      prompt: amount ? `${amount}, noté. C’était où ?` : 'C’était où ?',
      hint: 'Le nom du commerce',
    };
  }
  // « la carte de crédit » alors qu'il y en a plusieurs : on demande laquelle, en les nommant.
  if (!parsed.accountId && parsed.accountChoices.length > 1 && !alreadyAsked.has('account')) {
    const names = parsed.accountChoices.map((choice) => choice.name);
    const list = names.length === 2 ? names.join(' ou ') : `${names.slice(0, -1).join(', ')} ou ${names[names.length - 1]}`;
    const which = parsed.accountKind ? ACCOUNT_KIND_QUESTION[parsed.accountKind] : 'Lequel';
    return { field: 'account', prompt: `${which} : ${list} ?`, hint: `Par ex. « ${names[0]} »` };
  }
  const accounts = (context.accounts ?? []).filter((account) => !account.hidden);
  if (!parsed.accountId && accounts.length > 1 && !alreadyAsked.has('account')) {
    const examples = accounts.slice(0, 2).map((account) => `« ${account.name} »`).join(' ou ');
    const summary = [amount, parsed.merchant ? (income ? `de ${parsed.merchant}` : `chez ${parsed.merchant}`) : null]
      .filter(Boolean)
      .join(' ');
    const question = income ? 'Ça rentre dans quel compte ?' : 'T’as payé avec quel compte ?';
    return {
      field: 'account',
      prompt: summary ? `Parfait, ${summary}. ${question}` : question,
      hint: `Par ex. ${examples}`,
    };
  }
  return null;
}
