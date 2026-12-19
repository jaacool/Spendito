// File: src/business/handoverMerge.ts
/**
 * Loads a prepared backup WITHOUT losing what was entered in the meantime.
 * The prepared file is the base. From the current data we keep:
 *  - bookings the file does not know yet
 *  - categories the user confirmed that differ from the file
 *  - the newer account balances and the app settings
 */
import type { BackupData } from '../contracts/backup';
import type { CategoryRule, ReferenceBalance, Transaction } from '../types';
import { learnRule } from './learnedRules';

const TRANSACTIONS = '@spendito_transactions';
const RULES = '@spendito_category_rules';
const BALANCES = '@spendito_reference_balances';

function parse<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  return (JSON.parse(value) as T | null) ?? fallback;
}

const keyOf = (t: Transaction): string => t.externalId || t.id;

export function mergeBackups(current: BackupData, prepared: BackupData): BackupData {
  const currentBookings = parse<Transaction[]>(current.storage[TRANSACTIONS], []);
  const preparedBookings = parse<Transaction[]>(prepared.storage[TRANSACTIONS], []);
  const currentByKey = new Map(currentBookings.map(t => [keyOf(t), t]));
  const preparedKeys = new Set(preparedBookings.map(keyOf));
  const newlyConfirmed: Transaction[] = [];

  const merged = preparedBookings.map(booking => {
    const mine = currentByKey.get(keyOf(booking));
    if (!mine?.isUserConfirmed) return booking;
    if (booking.isUserConfirmed && booking.category === mine.category) return booking;
    const updated: Transaction = {
      ...booking,
      category: mine.category,
      type: mine.type,
      isManuallyCategized: mine.isManuallyCategized,
      isUserConfirmed: true,
      confidence: 1,
    };
    newlyConfirmed.push(updated);
    return updated;
  });
  const added = currentBookings.filter(t => !preparedKeys.has(keyOf(t)));
  newlyConfirmed.push(...added.filter(t => t.isUserConfirmed));

  const rules = newlyConfirmed.reduce(
    (list, t) => learnRule(list, t),
    parse<CategoryRule[]>(prepared.storage[RULES], [])
  );

  const balances = parse<Record<string, ReferenceBalance | null>>(prepared.storage[BALANCES], {});
  const currentBalances = parse<Record<string, ReferenceBalance | null>>(current.storage[BALANCES], {});
  for (const [account, mine] of Object.entries(currentBalances)) {
    if (mine && (!balances[account] || mine.date > balances[account]!.date)) balances[account] = mine;
  }

  const bookings = [...merged, ...added];
  return {
    ...prepared,
    transactionCount: bookings.length,
    storage: {
      ...prepared.storage,
      ...current.storage,
      [TRANSACTIONS]: JSON.stringify(bookings),
      [RULES]: JSON.stringify(rules),
      [BALANCES]: JSON.stringify(balances),
    },
  };
}

/** Is the content of the prepared file already in the app? */
export function containsPreparedData(
  current: BackupData, minCount: number, oldestBankBookingBefore: string
): boolean {
  const bookings = parse<Transaction[]>(current.storage[TRANSACTIONS], []);
  return bookings.length >= minCount &&
    bookings.some(t => t.sourceAccount === 'volksbank' && t.date < oldestBankBookingBefore);
}
