import assert from 'node:assert/strict';
import type { SimulatedAccount } from '@/types';
import {
  accountFromAnswer,
  buildVoiceMemory,
  isVoiceYes,
  spokenAmount,
  mergeVoiceAnswer,
  nextVoiceQuestion,
  parseVoiceConversation,
  type VoiceQuestionField,
} from './voiceFollowUp';

const accounts = [
  { id: 'visa', name: 'Visa Desjardins', kind: 'credit', balance: 0, last4: '9104' },
  { id: 'chq', name: 'Compte chèque', kind: 'checking', balance: 0 },
] as SimulatedAccount[];
const ctx = { accounts, categories: [], merchants: ['Costco', 'Petro-Canada'] };

// 1. Montant manquant → « Combien ? », la réponse passe devant la phrase.
let transcript = 'essence chez Petro-Canada';
let asked = new Set<VoiceQuestionField>();
let parsed = parseVoiceConversation(transcript, ctx, null);
assert.equal(nextVoiceQuestion(parsed, ctx, asked)?.field, 'amount');
asked.add('amount');
transcript = mergeVoiceAnswer(transcript, 'amount', '50$');
parsed = parseVoiceConversation(transcript, ctx, null);
assert.equal(parsed.amount, 50);
assert.equal(parsed.merchant, 'Petro-Canada');

// 2. Commerce manquant avec une clause carte : la réponse ne doit pas tomber dans la clause compte.
transcript = '30$ avec ma Visa';
asked = new Set();
parsed = parseVoiceConversation(transcript, ctx, null);
assert.equal(nextVoiceQuestion(parsed, ctx, asked)?.field, 'merchant');
transcript = mergeVoiceAnswer(transcript, 'merchant', 'Costco');
parsed = parseVoiceConversation(transcript, ctx, null);
assert.equal(parsed.merchant, 'Costco');
assert.equal(parsed.amount, 30);
assert.equal(parsed.accountId, 'visa');

// 3. Compte : réponse courte sans « carte ».
transcript = '12$ chez Costco';
asked = new Set(['amount', 'merchant']);
parsed = parseVoiceConversation(transcript, ctx, null);
assert.equal(nextVoiceQuestion(parsed, ctx, asked)?.field, 'account');
const override = accountFromAnswer('la Desjardins', ctx);
assert.equal(override?.accountId, 'visa');
parsed = parseVoiceConversation(transcript, ctx, override);
assert.equal(parsed.accountId, 'visa');
asked.add('account');
assert.equal(nextVoiceQuestion(parsed, ctx, asked), null);

// 4. Chaque champ n'est demandé qu'une fois ; un seul compte → pas de question compte.
parsed = parseVoiceConversation('truc', { ...ctx, accounts: [accounts[0]] }, null);
assert.equal(nextVoiceQuestion(parsed, { ...ctx, accounts: [accounts[0]] }, new Set(['amount', 'merchant'])), null);

// 5. Les questions reprennent ce qui a été dit.
parsed = parseVoiceConversation('essence chez Petro-Canada', ctx, null);
assert.equal(nextVoiceQuestion(parsed, ctx, new Set())?.prompt, 'Combien t’as payé chez Petro-Canada ?');
parsed = parseVoiceConversation('25 dollars', ctx, null);
assert.equal(nextVoiceQuestion(parsed, ctx, new Set())?.prompt, '25 $, noté. C’était où ?');
parsed = parseVoiceConversation('40$ chez Costco', ctx, null);
assert.equal(nextVoiceQuestion(parsed, ctx, new Set())?.prompt, 'Parfait, 40 $ chez Costco. T’as payé avec quel compte ?');
assert.equal(spokenAmount(12.5), '12,50 $');

// 6. Mémoire : un commerce déjà vu reprend sa dernière catégorie.
const memory = buildVoiceMemory([
  { label: 'Costco', type: 'expense', categoryId: 'maison', date: '2026-01-01' },
  { label: 'Costco', type: 'expense', categoryId: 'epicerie', date: '2026-02-01' },
]);
parsed = parseVoiceConversation('40$ chez Costco', ctx, null, memory);
assert.equal(parsed.categoryId, 'epicerie');

// 7. « la carte de crédit » : une seule → prise ; plusieurs → on demande laquelle.
parsed = parseVoiceConversation('40$ chez Costco avec la carte de crédit', ctx, null);
assert.equal(parsed.accountId, 'visa');
const twoCards = [...accounts, { id: 'mc', name: 'Mastercard BMO', kind: 'credit', balance: 0 }] as SimulatedAccount[];
const ctx2 = { ...ctx, accounts: twoCards };
parsed = parseVoiceConversation('40$ chez Costco avec la carte de crédit', ctx2, null);
assert.equal(parsed.accountId, null);
assert.equal(nextVoiceQuestion(parsed, ctx2, new Set())?.prompt, 'Quelle carte de crédit : Visa Desjardins ou Mastercard BMO ?');
assert.equal(accountFromAnswer('la Mastercard', ctx2)?.accountId, 'mc');
parsed = parseVoiceConversation('20$ chez IGA avec mon compte chèque', ctx2, null);
assert.equal(parsed.accountId, 'chq');

// 8. Confirmation vocale.
assert.equal(isVoiceYes('oui'), true);
assert.equal(isVoiceYes('ouais vas-y'), true);
assert.equal(isVoiceYes('c’est bon'), true);
assert.equal(isVoiceYes('non attends'), false);
assert.equal(isVoiceYes('pas tout de suite'), false);
assert.equal(isVoiceYes('le loyer'), false);

console.log('voiceFollowUp: ok');
