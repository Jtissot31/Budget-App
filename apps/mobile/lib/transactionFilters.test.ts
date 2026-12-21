/**
 * Activité filters.
 * Run: npx --yes tsx --tsconfig tsconfig.json lib/transactionFilters.test.ts
 */
import assert from 'node:assert/strict';
import {
  EMPTY_TX_FILTERS,
  amountHistogram,
  counterpartyOptions,
  counterpartyStats,
  matchesTxFilters,
  nameFilterLabel,
  txKind,
} from './transactionFilters';
import type { Transaction } from '@/types';

const now = new Date('2026-11-03T12:00:00');
const tx = (partial: Partial<Transaction>): Transaction =>
  ({ id: Math.random().toString(36), label: 'X', amount: 10, type: 'expense', date: '2026-11-02T12:00:00', categoryId: 'cat-a', ...partial }) as Transaction;

const iga = tx({ label: 'IGA', categoryId: 'cat-budget-epicerie' });
const pay = tx({ label: 'Edm', type: 'income' });
const toFriend = tx({ label: 'Virement', note: 'destinataire:Marie' });
const oldIga = tx({ label: 'IGA', date: '2026-09-15T12:00:00', categoryId: 'cat-budget-epicerie' });
const all = [iga, pay, toFriend, oldIga];

// Person transfers count as transfers, not expenses.
assert.equal(txKind(toFriend), 'transfer');
assert.equal(txKind(iga), 'expense');

// The « who » filter follows the type, and has no meaning without one.
assert.equal(nameFilterLabel('expense'), 'Marchand');
assert.equal(nameFilterLabel('income'), 'Employeur ou payeur');
assert.equal(nameFilterLabel('transfer'), 'Contact');
assert.equal(nameFilterLabel('all'), null);
assert.deepEqual(counterpartyOptions(all, 'expense'), ['IGA']);
assert.deepEqual(counterpartyOptions(all, 'transfer'), ['Marie']);
assert.deepEqual(counterpartyOptions(all, 'all'), []);

const count = (filters: Partial<typeof EMPTY_TX_FILTERS>) =>
  all.filter((t) => matchesTxFilters(t, { ...EMPTY_TX_FILTERS, ...filters }, now)).length;
assert.equal(count({}), 4);
assert.equal(count({ type: 'expense' }), 2);
assert.equal(count({ type: 'expense', period: 'this-month' }), 1);
assert.equal(count({ type: 'expense', period: 'last-3-months' }), 2);
assert.equal(count({ type: 'transfer', name: 'Marie' }), 1);
assert.equal(count({ type: 'expense', categoryId: 'cat-budget-epicerie' }), 2);
assert.equal(count({ period: 'custom', from: '2026-09-01', to: '2026-09-30' }), 1);
assert.equal(count({ period: 'custom', from: '2026-11-01', to: '' }), 3);
assert.equal(count({ minAmount: 10, maxAmount: 10 }), 4);
assert.equal(count({ minAmount: 11 }), 0);
assert.deepEqual(counterpartyStats(all, 'expense').map((x) => [x.name, x.count]), [['IGA', 2]]);
assert.deepEqual(amountHistogram([iga, tx({ amount: -40 })], 4), { max: 40, counts: [0, 1, 0, 1] });
// A name left over without a type is ignored.
assert.equal(count({ name: 'IGA' }), 4);

console.log('transactionFilters tests passed');
