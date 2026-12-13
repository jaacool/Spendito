// File: src/business/learnedRules.ts
/**
 * Gelernte Regeln: what Spendito remembers when the user confirms or corrects a
 * category. Pure functions, no storage access.
 *
 * Why this is strict: PayPal bookings always have the counterparty "PayPal", and bank
 * texts are full of technical words ("SecureGo", "EREF"). An older version learned such
 * words as if they were a person. One confirmed vet bill then turned every PayPal
 * expense with a similar amount into "Tierarzt". Therefore:
 *  - words that say nothing about the purpose are neither learned nor matched
 *  - whole words are compared, never parts of words
 *  - a person needs two matching name parts ("Maria" alone is not enough)
 *  - a match by text only is never "sure" when it rests on a single word or on the
 *    text of another person
 */
import type { Category, CategoryRule } from '../types';

// Learned rules can be boosted, but never above this priority
const MAX_RULE_PRIORITY = 300;
const LEARNED_RULE_PRIORITY = 150;
const MIN_WORD_LENGTH = 4;
const MAX_TEXT_WORDS = 3;
const MAX_NAME_WORDS = 3;
// Regex that never matches: the rule only works by counterparty
export const NEVER_MATCHES = '(?!)';

// Words that appear in all kinds of bookings and therefore say nothing about the purpose
const MEANINGLESS_WORDS = new Set([
  // Payment services and technical bank words
  'paypal', 'europe', 'securego', 'plus', 'iban', 'eref', 'mref', 'kref', 'cred', 'svwz', 'pplxlul',
  'transaktion', 'transaction', 'transfer', 'guthaben', 'einkauf', 'zahlung', 'payment', 'payments',
  'überweisung', 'ueberweisung', 'echtzeitüberweisung', 'lastschrift', 'basislastschrift', 'gutschrift',
  'rückbuchung', 'dauerauftrag', 'kartendaten', 'konto', 'verwendungszweck', 'sent', 'from', 'revolut',
  'unbekannt', 'unknown', 'name', 'euro', 'rechnung', 'factura', 'invoice', 'betrag', 'teil', 'gmbh',
  // Fill words
  'eine', 'einen', 'einer', 'eines', 'dank', 'vielen', 'danke', 'bitte', 'jetzt', 'rest', 'noch', 'auch',
  'unser', 'unsere', 'unseren', 'euch', 'eure', 'euer', 'eurer', 'nach', 'über', 'oder', 'alle', 'allen',
  'alles', 'diese', 'dieser', 'freien', 'freie', 'verfügung', 'verfugung', 'kleine', 'kleinen', 'kleiner',
  'weiße', 'weißen', 'liebe', 'lieben', 'grüße', 'verein',
  // An animal alone does not tell whether it is a donation, a vet bill or a transport
  'hund', 'hunde', 'hunden', 'hündin', 'hündinnen', 'welpe', 'welpen', 'katze', 'katzen', 'tiere', 'pups',
  // Months
  'januar', 'februar', 'märz', 'april', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember',
]);

// "BIC: ABCDEF12", "EREF: 123-XY": reference codes are different for every booking
const REFERENCE_CODES = /\b(iban|bic|eref|mref|kref|cred|tan)\s*[:+]\s*\S+/gi;
// Fees repeat the text of the payment they belong to ("PayPal-Gebühr (Spende für Nisha)")
const PAYPAL_FEE = /^paypal-gebühr\b/i;

export type LearnedMatch = 'person-and-text' | 'person' | 'text' | 'weak-text';

export interface Correction {
  description: string;
  category: Category;
  amount?: number;
  counterparty?: string;
}

export const isPayPalFee = (description: string, amount: number): boolean =>
  amount < 0 && PAYPAL_FEE.test(description.trim());

const isMeaningful = (word: string): boolean =>
  word.length >= MIN_WORD_LENGTH && !MEANINGLESS_WORDS.has(word);

const unique = (words: string[]): string[] => [...new Set(words)];

/** "Maria-Felicia Müller" -> ["maria", "felicia", "müller"] */
function splitWords(text: string): string[] {
  return text.toLowerCase().replace(REFERENCE_CODES, ' ').split(/[^a-zäöüß]+/).filter(Boolean);
}

/** Older versions glued words together ("Maria-Felicia" -> "mariafelicia"). */
function gluedWords(text: string): string[] {
  return text.toLowerCase().replace(/[^a-zäöüß\s]/g, '').split(/\s+/).filter(Boolean);
}

const meaningfulWords = (text: string): string[] => unique(splitWords(text).filter(isMeaningful));

const patternWords = (pattern: string | undefined): string[] =>
  !pattern || pattern === NEVER_MATCHES ? [] : pattern.split('|').filter(isMeaningful);

function countHits(words: string[], text: string): number {
  if (words.length === 0) return 0;
  const present = new Set([...splitWords(text), ...gluedWords(text)]);
  return words.filter(word => present.has(word)).length;
}

function isAmountInRange(rule: CategoryRule, amount: number): boolean {
  const abs = Math.abs(amount);
  return (rule.minAmount === undefined || abs >= rule.minAmount) &&
    (rule.maxAmount === undefined || abs <= rule.maxAmount);
}

/** How well does a learned rule fit a booking? null = not at all. */
export function matchLearnedRule(
  rule: CategoryRule, description: string, amount: number, counterparty = ''
): LearnedMatch | null {
  if (!isAmountInRange(rule, amount)) return null;

  const nameWords = patternWords(rule.counterpartyPattern);
  const textWords = patternWords(rule.pattern);
  const personFits = nameWords.length > 0 &&
    countHits(nameWords, counterparty) >= Math.min(2, nameWords.length);
  const textHits = countHits(textWords, description);

  if (personFits) return textHits > 0 ? 'person-and-text' : 'person';
  // Same animal names, but another person (a vet vs. a foster home): no proof for the purpose
  if (textHits >= 2 && nameWords.length === 0) return 'text';
  return textHits > 0 ? 'weak-text' : null;
}

/** Amount range of the last 10 learned amounts, with tolerance. */
function withAmount(rule: CategoryRule, amount: number | undefined): CategoryRule {
  if (amount === undefined) return rule;
  const amounts = [...(rule.amountStats?.amounts ?? []), Math.abs(amount)].slice(-10);
  const min = Math.min(...amounts);
  const max = Math.max(...amounts);
  const avg = amounts.reduce((sum, value) => sum + value, 0) / amounts.length;
  const tolerance = Math.max((max - min) * 0.2, avg * 0.2);
  return {
    ...rule,
    amountStats: { amounts, min, max, avg },
    minAmount: Math.max(0, Math.floor(min - tolerance)),
    maxAmount: Math.ceil(max + tolerance),
  };
}

/** Learn from a confirmed or corrected booking. Returns the new rule list. */
export function learnRule(rules: CategoryRule[], correction: Correction): CategoryRule[] {
  const { description, category, amount, counterparty = '' } = correction;
  if (amount !== undefined && isPayPalFee(description, amount)) return rules;

  const textWords = meaningfulWords(description).slice(0, MAX_TEXT_WORDS);
  const nameWords = meaningfulWords(counterparty).slice(0, MAX_NAME_WORDS);
  if (textWords.length === 0 && nameWords.length === 0) return rules;

  const pattern = textWords.length > 0 ? textWords.join('|') : NEVER_MATCHES;
  const counterpartyPattern = nameWords.length > 0 ? nameWords.join('|') : undefined;

  // A newer correction wins over the same rule with another category
  const kept = rules.filter(rule => !(
    rule.isUserDefined && rule.category !== category &&
    rule.pattern === pattern && rule.counterpartyPattern === counterpartyPattern
  ));

  // Strengthen a rule only if it is about the same person - or, without a person, the
  // same text. Merging different people made the rules match almost everything.
  const existing = kept.find(rule =>
    rule.isUserDefined && rule.category === category &&
    rule.counterpartyPattern === counterpartyPattern &&
    (counterpartyPattern !== undefined || rule.pattern === pattern)
  );
  if (existing) {
    const words = unique([...patternWords(existing.pattern), ...textWords]).slice(0, 12);
    const boosted = withAmount({
      ...existing,
      pattern: words.length > 0 ? words.join('|') : NEVER_MATCHES,
      priority: Math.min(existing.priority + 10, MAX_RULE_PRIORITY),
      matchCount: existing.matchCount + 1,
    }, amount);
    return kept.map(rule => (rule === existing ? boosted : rule));
  }

  return [...kept, withAmount({
    id: `rule_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    pattern,
    counterpartyPattern,
    category,
    priority: LEARNED_RULE_PRIORITY,
    matchCount: 1,
    createdAt: new Date().toISOString(),
    isUserDefined: true,
  }, amount)];
}

/**
 * Remove meaningless words from a rule learned by an older version.
 * Returns null if nothing useful is left, and the same object if nothing changed.
 */
export function cleanLearnedRule(rule: CategoryRule): CategoryRule | null {
  const textWords = patternWords(rule.pattern);
  const nameWords = patternWords(rule.counterpartyPattern);
  if (textWords.length === 0 && nameWords.length === 0) return null;

  const pattern = textWords.length > 0 ? textWords.join('|') : NEVER_MATCHES;
  const counterpartyPattern = nameWords.length > 0 ? nameWords.join('|') : undefined;
  if (pattern === rule.pattern && counterpartyPattern === rule.counterpartyPattern) return rule;
  return { ...rule, pattern, counterpartyPattern };
}
