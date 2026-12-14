/**
 * Expense ↔ recurring bill matching (Agenda « Payé », « Facture payée » toast).
 * Run: npx --yes tsx --tsconfig tsconfig.json lib/recurringPaymentMatch.test.ts
 */
import assert from 'node:assert/strict';
import { findRecurringBillPaidBy, hasMatchingRecurringPaymentTransaction } from './recurringPaymentMatch';
import type { RecurringPayment, Transaction } from '@/types';

const hydro = {
  id: 'rp-hydro',
  name: 'Hydro-Québec',
  amount: 94.5,
  frequency: 'monthly',
  nextDate: '2026-10-08',
  active: true,
} as unknown as RecurringPayment;

function expense(label: string, amount: number, date: string): Transaction {
  return { id: `tx-${date}`, label, amount, type: 'expense', date, categoryId: 'cat-budget-factures' } as Transaction;
}

// Paid 5 days early (the owner's case): it pays the November bill.
const early = findRecurringBillPaidBy(expense('Hydro-Québec', 94.5, '2026-11-03T12:00:00'), [hydro]);
assert.equal(early?.name, 'Hydro-Québec');

// Posted 3 days late still counts.
assert.ok(findRecurringBillPaidBy(expense('Hydro-Québec', 94.5, '2026-11-11T12:00:00'), [hydro]));

// Far from any due date, another merchant, or a very different amount: a plain expense.
assert.equal(findRecurringBillPaidBy(expense('Hydro-Québec', 94.5, '2026-11-20T12:00:00'), [hydro]), null);
assert.equal(findRecurringBillPaidBy(expense('IGA', 94.5, '2026-11-03T12:00:00'), [hydro]), null);
assert.equal(findRecurringBillPaidBy(expense('Hydro-Québec', 300, '2026-11-03T12:00:00'), [hydro]), null);

// The Agenda sees the November occurrence as paid by the early expense.
assert.ok(
  hasMatchingRecurringPaymentTransaction(
    { name: 'Hydro-Québec', amount: 94.5 } as never,
    '2026-11-08',
    [expense('Hydro-Québec', 94.5, '2026-11-03T12:00:00')],
  ),
);

console.log('recurringPaymentMatch tests passed');
