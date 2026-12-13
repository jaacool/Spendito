// File: src/services/categorization.ts
import AsyncStorage from '@react-native-async-storage/async-storage';
import { reportSaved, reportSaveFailed } from './dataChanges';
import { Category, CategoryRule, Transaction, EXPENSE_CATEGORIES, TRANSFER_CATEGORIES } from '../types';
import { duplicateDetectionService } from './duplicateDetection';
import { LearnedMatch, cleanLearnedRule, isPayPalFee, learnRule, matchLearnedRule } from '../business/learnedRules';

const RULES_STORAGE_KEY = '@spendito_category_rules';
// Unreadable rules are parked here instead of being overwritten by the defaults
const RULES_CORRUPT_BACKUP_KEY = '@spendito_category_rules_corrupt_backup';
// Rule statistics are written at most every X ms (categorize runs hundreds of times per import)
const SAVE_DEBOUNCE_MS = 1000;

// Vermittlungsanzeigen & Werbung (Kleinanzeigen, Social-Media-Anzeigen, Flyer, ...)
const ADVERTISING_PATTERN =
  'anzeige|inserat|kleinanzeigen|werbung|werbe|tierheimhelden|facebook|instagram|meta platforms|google ?ads|flyer|plakat|banner';
// Remembers that the advertising rule was added to the rules of existing users
const ADVERTISING_RULE_MIGRATION_KEY = '@spendito_migration_advertising_rule';

// Default rules for initial categorization
const DEFAULT_RULES: Omit<CategoryRule, 'id' | 'createdAt' | 'matchCount'>[] = [
  // Transfer patterns (highest priority - check first)
  { pattern: 'guthaben.?transfer|umbuchung|übertrag|transfer zwischen|eigenes konto', category: 'transfer', priority: 150, isUserDefined: false },
  { pattern: 'paypal.*einzahlung|einzahlung.*paypal|paypal.*auszahlung|auszahlung.*paypal', category: 'transfer', priority: 150, isUserDefined: false },
  { pattern: 'paypal guthaben|paypal-guthaben|guthaben paypal', category: 'transfer', priority: 150, isUserDefined: false },
  
  // Income patterns
  { pattern: 'spende|donation|geschenk', category: 'donation', priority: 100, isUserDefined: false },
  { pattern: 'schutzgebühr|schutzgeb|adoption', category: 'protection_fee', priority: 100, isUserDefined: false },
  { pattern: 'mitglied|beitrag|membership', category: 'membership', priority: 100, isUserDefined: false },
  
  // Expense patterns
  { pattern: 'tierarzt|tierärzt|vet|tierklinik|tiermedizin|impf|kastration|sterilisation|medikament', category: 'veterinary', priority: 100, isUserDefined: false },
  { pattern: 'pflegestelle|pflege|unterbringung|pension|foster|futter|fressnapf|zooplus', category: 'foster_care', priority: 100, isUserDefined: false },
  { pattern: 'transport|fahrt|benzin|tankstelle|flug|fähre|reise', category: 'transport', priority: 100, isUserDefined: false },
  { pattern: ADVERTISING_PATTERN, category: 'advertising', priority: 100, isUserDefined: false },
  { pattern: 'büro|porto|druck|verwaltung|versicherung|bank|gebühr|steuer', category: 'administration', priority: 90, isUserDefined: false },
];

// How sure a match is. Below 0.7 the app shows "Unsicher".
const CONFIDENCE = { personAndText: 0.95, person: 0.85, text: 0.75, keyword: 0.85, weakText: 0.5 };

function matchesKeywords(rule: CategoryRule, description: string): boolean {
  try {
    return new RegExp(rule.pattern, 'i').test(description);
  } catch {
    return false; // Invalid regex, skip
  }
}

class CategorizationService {
  private rules: CategoryRule[] = [];
  private initialized = false;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  async initialize(force = false): Promise<void> {
    if (this.initialized && !force) return;
    
    try {
      // 1. Try to load local rules first
      // `force` only means "reload from storage" - it must NEVER reset the
      // learned rules to the defaults (that used to wipe all user corrections).
      const stored = await AsyncStorage.getItem(RULES_STORAGE_KEY);
      let parsed: CategoryRule[] | null = null;
      if (stored) {
        try {
          const value = JSON.parse(stored);
          if (Array.isArray(value)) parsed = value;
        } catch {
          parsed = null;
        }
        if (!parsed) {
          // Never silently overwrite the user's learned rules - keep a copy
          console.error('[Categorization] Stored rules unreadable - backup kept, using defaults');
          await AsyncStorage.setItem(RULES_CORRUPT_BACKUP_KEY, stored);
        }
      }
      
      if (parsed) {
        this.rules = parsed;
        // Repair rules damaged by older versions, then ensure transfer rules exist
        if (this.repairLearnedRules()) await this.saveRules();
        await this.ensureTransferRules();
        await this.ensureAdvertisingRule();
      } else {
        // Initialize with default rules
        this.rules = DEFAULT_RULES.map((rule, index) => ({
          ...rule,
          id: `default_${index}`,
          createdAt: new Date().toISOString(),
          matchCount: 0,
        }));
        await this.saveRules();
        // New installs already have the rule - no migration needed
        await AsyncStorage.setItem(ADVERTISING_RULE_MIGRATION_KEY, 'done');
      }
    } catch (error) {
      console.error('Failed to load categorization rules:', error);
      this.rules = [];
    }
    
    this.initialized = true;
  }

  private async saveRules(): Promise<void> {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    const value = JSON.stringify(this.rules);
    try {
      await AsyncStorage.setItem(RULES_STORAGE_KEY, value);
      reportSaved(RULES_STORAGE_KEY);
    } catch (error) {
      console.error('Failed to save categorization rules:', error);
      reportSaveFailed(RULES_STORAGE_KEY, value);
    }
  }

  /**
   * Save match statistics later in one go instead of once per categorized booking.
   */
  private scheduleSave(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.saveRules();
    }, SAVE_DEBOUNCE_MS);
  }

  /**
   * Find the category of a booking. Order, most reliable first:
   *   1. PayPal fees and transfers between own accounts
   *   2. learned rules that fit the person
   *   3. default keywords ("Tierarzt", "Spende", ...)
   *   4. learned rules that fit the text - with only one word it stays "Unsicher"
   */
  categorize(
    description: string, 
    amount: number, 
    counterparty?: string
  ): { category: Category; confidence: number } {
    if (isPayPalFee(description, amount)) {
      return { category: 'administration', confidence: 0.95 };
    }

    const isExpense = amount < 0;
    const fitsDirection = (category: Category) =>
      TRANSFER_CATEGORIES.includes(category as any) ||
      isExpense === EXPENSE_CATEGORIES.includes(category as any);
    const rules = this.rules
      .filter(rule => fitsDirection(rule.category))
      .sort((a, b) => b.priority - a.priority);
    const defaults = rules.filter(rule => !rule.isUserDefined && matchesKeywords(rule, description));
    const learned = rules
      .filter(rule => rule.isUserDefined)
      .map(rule => ({ rule, match: matchLearnedRule(rule, description, amount, counterparty) }));
    const learnedBy = (match: LearnedMatch) => learned.find(entry => entry.match === match)?.rule;

    const candidates: [CategoryRule | undefined, number][] = [
      [defaults.find(rule => rule.category === 'transfer'), CONFIDENCE.keyword],
      [learnedBy('person-and-text'), CONFIDENCE.personAndText],
      [learnedBy('person'), CONFIDENCE.person],
      [defaults[0], CONFIDENCE.keyword],
      [learnedBy('text'), CONFIDENCE.text],
      [learnedBy('weak-text'), CONFIDENCE.weakText],
    ];
    for (const [rule, confidence] of candidates) {
      if (!rule) continue;
      rule.matchCount++;
      this.scheduleSave();
      return { category: rule.category, confidence };
    }

    // Default category based on transaction type
    return {
      category: isExpense ? 'other_expense' : 'other_income',
      confidence: 0.1,
    };
  }

  async addRule(
    pattern: string, 
    category: Category, 
    isUserDefined = true, 
    minAmount?: number, 
    maxAmount?: number
  ): Promise<CategoryRule> {
    const newRule: CategoryRule = {
      id: `rule_${Date.now()}`,
      pattern,
      category,
      priority: isUserDefined ? 150 : 100, // User rules have higher priority
      matchCount: 0,
      createdAt: new Date().toISOString(),
      isUserDefined,
      minAmount,
      maxAmount,
    };
    
    this.rules.push(newRule);
    await this.saveRules();
    return newRule;
  }

  async learnFromCorrection(
    description: string, 
    correctCategory: Category, 
    amount?: number,
    counterparty?: string
  ): Promise<void> {
    this.rules = learnRule(this.rules, { description, category: correctCategory, amount, counterparty });
    await this.saveRules();
  }

  getRules(): CategoryRule[] {
    return [...this.rules];
  }

  async deleteRule(ruleId: string): Promise<void> {
    this.rules = this.rules.filter(r => r.id !== ruleId);
    await this.saveRules();
  }

  async resetToDefaults(): Promise<void> {
    this.rules = DEFAULT_RULES.map((rule, index) => ({
      ...rule,
      id: `default_${index}`,
      createdAt: new Date().toISOString(),
      matchCount: 0,
    }));
    await this.saveRules();
  }

  /**
   * Repair rules written by older versions (idempotent, returns true if changed):
   *  - default rules got amount ranges and ever growing priority from learning
   *  - learned rules contained words like "paypal" or "securego" (matched almost everything)
   */
  private repairLearnedRules(): boolean {
    let changed = false;
    const repaired: CategoryRule[] = [];
    
    for (const rule of this.rules) {
      if (!rule.isUserDefined) {
        const original = DEFAULT_RULES.find(d => d.pattern === rule.pattern && d.category === rule.category);
        const needsReset =
          rule.minAmount !== undefined || rule.maxAmount !== undefined || rule.amountStats !== undefined ||
          rule.counterpartyPattern !== undefined || (original && rule.priority !== original.priority);
        if (needsReset) {
          const { minAmount, maxAmount, amountStats, counterpartyPattern, ...rest } = rule;
          repaired.push({ ...rest, priority: original ? original.priority : rule.priority });
          changed = true;
          continue;
        }
      } else {
        const cleaned = cleanLearnedRule(rule);
        if (cleaned !== rule) changed = true;
        if (cleaned) repaired.push(cleaned);
        continue;
      }
      repaired.push(rule);
    }
    
    this.rules = repaired;
    return changed;
  }

  /**
   * Ensure transfer rules exist (migration for existing users)
   */
  private async ensureTransferRules(): Promise<void> {
    const hasTransferRule = this.rules.some(r => r.category === 'transfer');
    if (!hasTransferRule) {
      // Add transfer rules for existing users
      const transferRules = DEFAULT_RULES.filter(r => r.category === 'transfer');
      for (const rule of transferRules) {
        this.rules.push({
          ...rule,
          id: `transfer_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
          createdAt: new Date().toISOString(),
          matchCount: 0,
        });
      }
      await this.saveRules();
    }
  }

  /**
   * One-time migration: give existing users the default rule for "Vermittlung & Werbung".
   * Only ADDS a rule - nothing existing is changed. The flag makes sure the rule is not
   * brought back if the user deletes it later.
   */
  private async ensureAdvertisingRule(): Promise<void> {
    if (await AsyncStorage.getItem(ADVERTISING_RULE_MIGRATION_KEY)) return;

    if (!this.rules.some(r => r.category === 'advertising' && !r.isUserDefined)) {
      const rule = DEFAULT_RULES.find(r => r.category === 'advertising');
      if (rule) {
        this.rules.push({
          ...rule,
          id: `default_advertising_${Date.now()}`,
          createdAt: new Date().toISOString(),
          matchCount: 0,
        });
        await this.saveRules();
      }
    }
    await AsyncStorage.setItem(ADVERTISING_RULE_MIGRATION_KEY, 'done');
  }

  /**
   * Re-categorize all unconfirmed transactions based on current rules
   * Returns transactions that were re-categorized
   */
  recategorizeUnconfirmed(transactions: Transaction[]): Transaction[] {
    const updated: Transaction[] = [];
    
    for (const tx of transactions) {
      // Skip confirmed transactions
      if (tx.isUserConfirmed || tx.isManuallyCategized) {
        continue;
      }
      
      // Skip transfers detected from bank/PayPal structure (not from text rules).
      // Re-categorizing them would turn an internal transfer into income/expense
      // and count the same money twice.
      if (tx.isDuplicate || tx.isGuthabenTransfer || duplicateDetectionService.isBankPayPalTransfer(tx)) {
        continue;
      }
      
      // Re-categorize
      const { category, confidence } = this.categorize(tx.description, tx.amount, tx.counterparty);
      
      // Only update if category changed (return a copy, never mutate the stored object)
      if (category !== tx.category) {
        const type: Transaction['type'] =
          category === 'transfer' ? 'transfer' : tx.amount >= 0 ? 'income' : 'expense';
        updated.push({ ...tx, category, confidence, type });
      }
    }
    
    return updated;
  }
}

export const categorizationService = new CategorizationService();
