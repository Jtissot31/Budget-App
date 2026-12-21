/**
 * Outils de l'assistant : ce qu'il peut lire et faire dans l'app, pour Gemini (function calling).
 *
 * Lire : vue d'ensemble, comptes et soldes, catégories de budget, transactions (recherche),
 * objectifs, prêts, paiements récurrents.
 * Faire : créer / modifier / supprimer un compte, une catégorie de budget, un objectif ;
 * ajouter / supprimer une transaction ; ouvrir un écran.
 *
 * Une suppression ne passe que si le dernier message de la personne est un « oui » clair
 * (l'assistant doit d'abord demander). Rien ne s'efface sur une simple supposition du modèle.
 */

import { CATEGORY_COLOR_OPTIONS, INCOME_CATEGORY, UNCATEGORIZED_TRANSACTION_CATEGORY } from '@/constants/categoryOptions';
import { getTransactionAccountDeltas } from '@/lib/accountTransactionFlow';
import {
  adjustSimulatedAccountBalance,
  deleteCategoryBudget,
  deleteSavingsGoal,
  deleteSimulatedAccount,
  deleteTransactionById,
  getCategories,
  getCategoryBudgets,
  getDashboard,
  getLoans,
  getRecurringPayments,
  getSavingsGoals,
  getSimulatedAccounts,
  getTransactionById,
  getTransactions,
  insertSimulatedAccount,
  insertTransaction,
  upsertCategory,
  upsertCategoryBudget,
  upsertSavingsGoal,
} from '@/lib/db';
import { createLocalTransaction } from '@/lib/sync';
import { isVoiceYes } from '@/lib/voiceFollowUp';
import type { AccountKind, SimulatedAccount } from '@/types';

type Schema = {
  type: 'OBJECT' | 'STRING' | 'NUMBER' | 'BOOLEAN' | 'INTEGER';
  description?: string;
  enum?: string[];
  properties?: Record<string, Schema>;
  required?: string[];
};

export type FunctionDeclaration = { name: string; description: string; parameters?: Schema };

/** Écrans que l'assistant peut ouvrir. */
export const ASSISTANT_SCREENS: Record<string, string> = {
  accueil: '/',
  transactions: '/(tabs)/transactions',
  budget: '/(tabs)/budgets',
  agenda: '/(tabs)/goals',
  portefeuille: '/(tabs)/accounts',
  reglages: '/(tabs)/settings',
  prets: '/loans',
  objectifs: '/savings-goals',
  copilote: '/copilot',
  patrimoine: '/patrimoine',
  abonnements: '/subscriptions-insights',
  analyse: '/transactions-insights',
  scanner: '/scan',
  alertes: '/alert-center',
};

export type AssistantNavigation = { pathname: string; params?: Record<string, string> };

export type ToolContext = {
  /** Dernier message de la personne : une suppression exige un « oui » clair dedans. */
  lastUserText: string;
  navigate: (to: AssistantNavigation) => void;
};

const str = (description: string, extra?: Partial<Schema>): Schema => ({ type: 'STRING', description, ...extra });
const num = (description: string): Schema => ({ type: 'NUMBER', description });
const obj = (properties: Record<string, Schema>, required: string[] = []): Schema => ({
  type: 'OBJECT',
  properties,
  required,
});

const ACCOUNT_KINDS = ['checking', 'savings', 'credit', 'cash'];

export const ASSISTANT_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'get_overview',
    description: 'Vue d’ensemble du mois : solde total, revenus, dépenses, budget du mois.',
  },
  {
    name: 'list_accounts',
    description: 'Liste les comptes avec leur id, type, institution et solde (crédit = montant dû, négatif).',
  },
  {
    name: 'create_account',
    description: 'Crée un compte (chèque, épargne, carte de crédit ou comptant).',
    parameters: obj(
      {
        name: str('Nom du compte, ex. « Compte chèque Desjardins »'),
        kind: str('Type de compte', { enum: ACCOUNT_KINDS }),
        balance: num('Solde de départ en dollars (pour une carte de crédit : montant dû, positif)'),
        institution: str('Banque ou émetteur, optionnel'),
        last4: str('4 derniers chiffres, optionnel'),
        credit_limit: num('Limite de crédit, seulement pour une carte de crédit'),
      },
      ['name', 'kind'],
    ),
  },
  {
    name: 'update_account',
    description: 'Modifie le nom, le solde, l’institution ou la limite d’un compte existant.',
    parameters: obj(
      {
        account_id: str('Id du compte (de list_accounts)'),
        name: str('Nouveau nom'),
        balance: num('Nouveau solde en dollars (carte de crédit : montant dû, positif)'),
        institution: str('Nouvelle institution'),
        credit_limit: num('Nouvelle limite de crédit'),
      },
      ['account_id'],
    ),
  },
  {
    name: 'delete_account',
    description:
      'Supprime un compte. Demande TOUJOURS d’abord la confirmation en nommant le compte, puis appelle cet outil seulement après un « oui ».',
    parameters: obj({ account_id: str('Id du compte') }, ['account_id']),
  },
  {
    name: 'list_budget_categories',
    description: 'Catégories de budget avec leur id, limite mensuelle et montant dépensé ce mois-ci.',
  },
  {
    name: 'create_budget_category',
    description: 'Crée une catégorie de budget avec une limite mensuelle.',
    parameters: obj(
      {
        name: str('Nom de la catégorie, ex. « Animaux »'),
        monthly_limit: num('Limite par mois en dollars'),
        icon: str('Nom d’icône Ionicons optionnel, ex. « paw-outline »'),
      },
      ['name', 'monthly_limit'],
    ),
  },
  {
    name: 'update_budget_category',
    description: 'Renomme une catégorie de budget ou change sa limite mensuelle.',
    parameters: obj(
      {
        category_id: str('Id de la catégorie (de list_budget_categories)'),
        name: str('Nouveau nom'),
        monthly_limit: num('Nouvelle limite mensuelle en dollars'),
      },
      ['category_id'],
    ),
  },
  {
    name: 'delete_budget_category',
    description: 'Retire une catégorie du budget. Demande TOUJOURS la confirmation d’abord.',
    parameters: obj({ category_id: str('Id de la catégorie') }, ['category_id']),
  },
  {
    name: 'search_transactions',
    description:
      'Cherche des transactions par texte (commerce, libellé) et/ou par période. Renvoie les plus récentes d’abord.',
    parameters: obj({
      query: str('Texte à chercher, optionnel'),
      from: str('Date de début AAAA-MM-JJ, optionnelle'),
      to: str('Date de fin AAAA-MM-JJ, optionnelle'),
      type: str('Type', { enum: ['expense', 'income', 'transfer'] }),
      limit: { type: 'INTEGER', description: 'Nombre max de résultats (défaut 15, max 50)' },
    }),
  },
  {
    name: 'add_transaction',
    description:
      'Ajoute une dépense ou un revenu et met à jour le solde du compte. Confirme le montant, le commerce et le compte avant si quelque chose est flou.',
    parameters: obj(
      {
        type: str('Type', { enum: ['expense', 'income'] }),
        amount: num('Montant en dollars, positif'),
        label: str('Commerce ou source, ex. « IGA »'),
        category_id: str('Id de catégorie de budget (dépense), optionnel'),
        account_id: str('Id du compte utilisé, optionnel'),
        date: str('Date AAAA-MM-JJ, défaut aujourd’hui'),
        note: str('Note optionnelle'),
      },
      ['type', 'amount', 'label'],
    ),
  },
  {
    name: 'delete_transaction',
    description: 'Supprime une transaction et remet le solde du compte. Demande TOUJOURS la confirmation d’abord.',
    parameters: obj({ transaction_id: str('Id de la transaction (de search_transactions)') }, ['transaction_id']),
  },
  {
    name: 'list_goals',
    description: 'Objectifs d’épargne avec leur id, montant épargné, cible et échéance.',
  },
  {
    name: 'create_goal',
    description: 'Crée un objectif d’épargne.',
    parameters: obj(
      {
        name: str('Nom, ex. « Voyage au Japon »'),
        target_amount: num('Montant visé en dollars'),
        current_amount: num('Déjà épargné, défaut 0'),
        due_date: str('Échéance AAAA-MM-JJ, optionnelle'),
      },
      ['name', 'target_amount'],
    ),
  },
  {
    name: 'update_goal',
    description: 'Modifie un objectif : nom, cible, montant épargné ou échéance.',
    parameters: obj(
      {
        goal_id: str('Id de l’objectif'),
        name: str('Nouveau nom'),
        target_amount: num('Nouvelle cible'),
        current_amount: num('Nouveau montant épargné'),
        due_date: str('Nouvelle échéance AAAA-MM-JJ'),
      },
      ['goal_id'],
    ),
  },
  {
    name: 'delete_goal',
    description: 'Supprime un objectif d’épargne. Demande TOUJOURS la confirmation d’abord.',
    parameters: obj({ goal_id: str('Id de l’objectif') }, ['goal_id']),
  },
  { name: 'list_loans', description: 'Prêts et obligations : solde restant, montant initial, taux, versement.' },
  {
    name: 'list_recurring_payments',
    description: 'Paiements récurrents (factures, abonnements, revenus) avec montant, fréquence et prochaine date.',
  },
  {
    name: 'open_screen',
    description: 'Ouvre un écran de l’app pour la personne.',
    parameters: obj(
      {
        screen: str('Écran', { enum: [...Object.keys(ASSISTANT_SCREENS), 'compte', 'objectif', 'pret', 'transaction'] }),
        id: str('Id de l’élément pour compte, objectif, pret ou transaction'),
      },
      ['screen'],
    ),
  },
];

type Args = Record<string, unknown>;

const round = (value: number) => Math.round(value * 100) / 100;
const asString = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const asNumber = (value: unknown) => {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value.replace(',', '.')) : NaN;
  return Number.isFinite(n) ? n : null;
};
const todayKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};
const newId = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

/** Les cartes de crédit sont stockées en négatif (dû) ; la personne parle en positif. */
function storedBalance(kind: AccountKind, spoken: number): number {
  return kind === 'credit' ? -Math.abs(spoken) : spoken;
}

function describeAccount(account: SimulatedAccount) {
  return {
    id: account.id,
    nom: account.name,
    type: account.kind,
    institution: account.institution ?? null,
    derniers_chiffres: account.last4 ?? null,
    solde: round(account.balance),
    limite_credit: account.creditLimit ?? null,
  };
}

function needsConfirmation(ctx: ToolContext, what: string) {
  if (isVoiceYes(ctx.lastUserText)) return null;
  return {
    ok: false,
    confirmation_requise: true,
    message: `Demande d'abord à la personne de confirmer la suppression de ${what}, puis rappelle l'outil après son « oui ».`,
  };
}

async function findAccount(id: string) {
  const accounts = await getSimulatedAccounts();
  return accounts.find((account) => account.id === id) ?? null;
}

export async function runAssistantTool(name: string, args: Args, ctx: ToolContext): Promise<Record<string, unknown>> {
  switch (name) {
    case 'get_overview': {
      const dashboard = await getDashboard();
      return {
        solde_total: round(dashboard.balance),
        revenus_du_mois: round(dashboard.monthlyIncome),
        depenses_du_mois: round(dashboard.monthlyExpenses),
        budget_du_mois: round(dashboard.monthlyBudgetLimit),
      };
    }

    case 'list_accounts': {
      const accounts = await getSimulatedAccounts();
      return { comptes: accounts.filter((account) => !account.hidden).map(describeAccount) };
    }

    case 'create_account': {
      const accountName = asString(args.name);
      const kind = (ACCOUNT_KINDS.includes(asString(args.kind)) ? asString(args.kind) : 'checking') as AccountKind;
      if (!accountName) return { ok: false, erreur: 'Nom manquant' };
      const account: SimulatedAccount = {
        id: newId('acct'),
        name: accountName,
        kind,
        balance: storedBalance(kind, asNumber(args.balance) ?? 0),
        institution: asString(args.institution) || undefined,
        last4: asString(args.last4).slice(-4) || undefined,
        creditLimit: kind === 'credit' ? asNumber(args.credit_limit) ?? undefined : undefined,
        createdAt: new Date().toISOString(),
      };
      await insertSimulatedAccount(account);
      return { ok: true, compte: describeAccount(account) };
    }

    case 'update_account': {
      const account = await findAccount(asString(args.account_id));
      if (!account) return { ok: false, erreur: 'Compte introuvable' };
      const balance = asNumber(args.balance);
      const limit = asNumber(args.credit_limit);
      const next: SimulatedAccount = {
        ...account,
        name: asString(args.name) || account.name,
        institution: asString(args.institution) || account.institution,
        balance: balance !== null ? storedBalance(account.kind, balance) : account.balance,
        creditLimit: limit !== null ? limit : account.creditLimit,
      };
      await insertSimulatedAccount(next);
      return { ok: true, compte: describeAccount(next) };
    }

    case 'delete_account': {
      const account = await findAccount(asString(args.account_id));
      if (!account) return { ok: false, erreur: 'Compte introuvable' };
      const blocked = needsConfirmation(ctx, `« ${account.name} »`);
      if (blocked) return blocked;
      await deleteSimulatedAccount(account.id);
      return { ok: true, supprime: account.name };
    }

    case 'list_budget_categories': {
      const budgets = await getCategoryBudgets();
      return {
        categories: budgets.map((budget) => ({
          id: budget.categoryId,
          nom: budget.categoryName,
          limite_mensuelle: round(budget.limitAmount),
          depense_ce_mois: round(budget.spent),
          restant: round(budget.limitAmount - budget.spent),
        })),
      };
    }

    case 'create_budget_category': {
      const categoryName = asString(args.name);
      const limit = asNumber(args.monthly_limit);
      if (!categoryName || limit === null) return { ok: false, erreur: 'Nom ou limite manquant' };
      const existing = (await getCategories()).find(
        (category) => category.name.toLowerCase() === categoryName.toLowerCase(),
      );
      const category = existing ?? {
        id: newId('cat'),
        name: categoryName,
        icon: asString(args.icon) || 'pricetag-outline',
        color: CATEGORY_COLOR_OPTIONS[0] ?? '#34D399',
      };
      if (!existing) await upsertCategory(category);
      await upsertCategoryBudget(category.id, Math.max(0, limit));
      return { ok: true, categorie: { id: category.id, nom: category.name, limite_mensuelle: round(limit) } };
    }

    case 'update_budget_category': {
      const id = asString(args.category_id);
      const budgets = await getCategoryBudgets();
      const budget = budgets.find((item) => item.categoryId === id);
      if (!budget) return { ok: false, erreur: 'Catégorie introuvable' };
      const newName = asString(args.name);
      if (newName && newName !== budget.categoryName) {
        await upsertCategory({ id, name: newName, icon: budget.categoryIcon, color: budget.categoryColor });
      }
      const limit = asNumber(args.monthly_limit);
      if (limit !== null) await upsertCategoryBudget(id, Math.max(0, limit));
      return {
        ok: true,
        categorie: { id, nom: newName || budget.categoryName, limite_mensuelle: round(limit ?? budget.limitAmount) },
      };
    }

    case 'delete_budget_category': {
      const id = asString(args.category_id);
      const budget = (await getCategoryBudgets()).find((item) => item.categoryId === id);
      if (!budget) return { ok: false, erreur: 'Catégorie introuvable' };
      const blocked = needsConfirmation(ctx, `la catégorie « ${budget.categoryName} »`);
      if (blocked) return blocked;
      await deleteCategoryBudget(id);
      return { ok: true, supprime: budget.categoryName };
    }

    case 'search_transactions': {
      const query = asString(args.query);
      const from = asString(args.from);
      const to = asString(args.to);
      const type = asString(args.type);
      const limit = Math.min(50, Math.max(1, Math.round(asNumber(args.limit) ?? 15)));
      const rows = (await getTransactions(query || undefined))
        .filter((tx) => (!from || tx.date.slice(0, 10) >= from) && (!to || tx.date.slice(0, 10) <= to))
        .filter((tx) => !type || tx.type === type)
        .sort((a, b) => b.date.localeCompare(a.date));
      return {
        total_trouve: rows.length,
        somme: round(rows.reduce((sum, tx) => sum + tx.amount, 0)),
        transactions: rows.slice(0, limit).map((tx) => ({
          id: tx.id,
          libelle: tx.label,
          montant: round(tx.amount),
          type: tx.type,
          date: tx.date.slice(0, 10),
          categorie: tx.categoryName ?? null,
        })),
      };
    }

    case 'add_transaction': {
      const type = asString(args.type) === 'income' ? 'income' : 'expense';
      const amount = asNumber(args.amount);
      const label = asString(args.label);
      if (amount === null || amount <= 0 || !label) return { ok: false, erreur: 'Montant ou libellé manquant' };
      const accountId = asString(args.account_id);
      const account = accountId ? await findAccount(accountId) : null;
      if (accountId && !account) return { ok: false, erreur: 'Compte introuvable' };

      let categoryId = type === 'income' ? INCOME_CATEGORY.id : asString(args.category_id);
      if (type === 'income') await upsertCategory(INCOME_CATEGORY);
      if (type === 'expense') {
        const known = categoryId ? (await getCategories()).some((category) => category.id === categoryId) : false;
        if (!known) {
          categoryId = UNCATEGORIZED_TRANSACTION_CATEGORY.id;
          await upsertCategory(UNCATEGORIZED_TRANSACTION_CATEGORY);
        }
      }
      const date = /^\d{4}-\d{2}-\d{2}$/.test(asString(args.date)) ? asString(args.date) : todayKey();
      const noteLines = [account ? `compte:${account.id}` : null, asString(args.note) || null].filter(Boolean);
      const tx = createLocalTransaction({
        label,
        amount: round(amount),
        type,
        date: `${date}T12:00:00`,
        categoryId,
        note: noteLines.join('\n') || undefined,
      });
      await insertTransaction({
        id: tx.id,
        label: tx.label,
        amount: tx.amount,
        type: tx.type,
        date: tx.date,
        categoryId: tx.categoryId,
        note: tx.note,
        syncStatus: 'pending',
      });
      if (account) await adjustSimulatedAccountBalance(account.id, type === 'income' ? amount : -amount);
      return {
        ok: true,
        transaction: { id: tx.id, libelle: label, montant: round(amount), type, date, compte: account?.name ?? null },
      };
    }

    case 'delete_transaction': {
      const tx = await getTransactionById(asString(args.transaction_id));
      if (!tx) return { ok: false, erreur: 'Transaction introuvable' };
      const blocked = needsConfirmation(ctx, `la transaction « ${tx.label} » de ${round(tx.amount)} $`);
      if (blocked) return blocked;
      for (const delta of getTransactionAccountDeltas(tx)) {
        await adjustSimulatedAccountBalance(delta.id, -delta.delta);
      }
      await deleteTransactionById(tx.id);
      return { ok: true, supprime: tx.label };
    }

    case 'list_goals': {
      const goals = await getSavingsGoals();
      return {
        objectifs: goals.map((goal) => ({
          id: goal.id,
          nom: goal.name,
          epargne: round(goal.currentAmount ?? 0),
          cible: round(goal.targetAmount ?? 0),
          echeance: goal.dueDate ?? null,
        })),
      };
    }

    case 'create_goal': {
      const goalName = asString(args.name);
      const target = asNumber(args.target_amount);
      if (!goalName || target === null) return { ok: false, erreur: 'Nom ou cible manquant' };
      const current = Math.max(0, asNumber(args.current_amount) ?? 0);
      const dueDate = asString(args.due_date);
      const goal = {
        id: newId('goal'),
        name: goalName,
        targetAmount: Math.max(0, target),
        currentAmount: current,
        initialSavedAmount: current,
        dueDate: /^\d{4}-\d{2}-\d{2}$/.test(dueDate) ? dueDate : undefined,
        color: CATEGORY_COLOR_OPTIONS[0] ?? '#34D399',
        icon: 'flag-outline',
        createdAt: new Date().toISOString(),
      };
      await upsertSavingsGoal(goal);
      return { ok: true, objectif: { id: goal.id, nom: goal.name, cible: goal.targetAmount, epargne: current } };
    }

    case 'update_goal': {
      const goal = (await getSavingsGoals()).find((item) => item.id === asString(args.goal_id));
      if (!goal) return { ok: false, erreur: 'Objectif introuvable' };
      const target = asNumber(args.target_amount);
      const current = asNumber(args.current_amount);
      const dueDate = asString(args.due_date);
      const next = {
        ...goal,
        name: asString(args.name) || goal.name,
        targetAmount: target !== null ? Math.max(0, target) : goal.targetAmount,
        currentAmount: current !== null ? Math.max(0, current) : goal.currentAmount,
        dueDate: /^\d{4}-\d{2}-\d{2}$/.test(dueDate) ? dueDate : goal.dueDate,
      };
      await upsertSavingsGoal(next);
      return { ok: true, objectif: { id: next.id, nom: next.name, cible: next.targetAmount, epargne: next.currentAmount } };
    }

    case 'delete_goal': {
      const goal = (await getSavingsGoals()).find((item) => item.id === asString(args.goal_id));
      if (!goal) return { ok: false, erreur: 'Objectif introuvable' };
      const blocked = needsConfirmation(ctx, `l'objectif « ${goal.name} »`);
      if (blocked) return blocked;
      await deleteSavingsGoal(goal.id);
      return { ok: true, supprime: goal.name };
    }

    case 'list_loans': {
      const loans = await getLoans();
      return {
        prets: loans.map((loan) => ({
          id: loan.id,
          nom: loan.name,
          preteur: loan.lender,
          restant: round(loan.balanceRemaining),
          initial: round(loan.principal),
          taux: loan.interestRate,
        })),
      };
    }

    case 'list_recurring_payments': {
      const payments = await getRecurringPayments();
      return {
        paiements: payments.map((payment) => ({
          id: payment.id,
          nom: payment.name,
          montant: round(payment.amount),
          type: payment.kind ?? 'payment',
          frequence: payment.frequency,
          prochaine_date: payment.nextDate ?? null,
          compte: payment.accountLabel,
        })),
      };
    }

    case 'open_screen': {
      const screen = asString(args.screen);
      const id = asString(args.id);
      const detail: Record<string, AssistantNavigation> = {
        compte: { pathname: '/account-detail', params: { accountId: id } },
        objectif: { pathname: '/goal-detail', params: { goalId: id } },
        pret: { pathname: '/loan-detail', params: { loanId: id } },
        transaction: { pathname: '/transaction-detail/[transactionId]', params: { transactionId: id } },
      };
      const target = detail[screen] && id ? detail[screen] : ASSISTANT_SCREENS[screen] ? { pathname: ASSISTANT_SCREENS[screen] } : null;
      if (!target) return { ok: false, erreur: 'Écran inconnu' };
      ctx.navigate(target);
      return { ok: true, ouvert: screen };
    }

    default:
      return { ok: false, erreur: `Outil inconnu : ${name}` };
  }
}
