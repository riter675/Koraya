import { personalApi, unwrapPersonal, type PersonalSchemas } from "./api";

/**
 * Arrival (lot P3.1): open the space, create the accounts the person ticked, optionally declare their balances.
 *
 * Opening is idempotent on the backend. Creating sources and accounts is not, so the flow is made resumable instead:
 * before creating anything it re-reads what exists and creates only what is missing, reusing a source left without
 * account by an interrupted attempt. Source names are unique per space on the backend (DUPLICATE_NAME), so even two
 * tabs racing cannot create a module twice. Declarations carry an Idempotency-Key per intent.
 */

export type AccountKind = "cash" | "momo" | "bank" | "other";
type SourceType = NonNullable<PersonalSchemas["CreateSourceRequest"]["type"]>;
export type Account = PersonalSchemas["AccountView"];
type Source = PersonalSchemas["SourceView"];

export interface KindSpec { kind: AccountKind; label: string; hint: string; sourceType: SourceType; module: string }

/** The four modules of the arrival screen, in its order. `module` names the brand colour of the pocket. */
export const ACCOUNT_KINDS: readonly KindSpec[] = [
  { kind: "cash", label: "Espèces", hint: "Le portefeuille, la caisse", sourceType: "CASH", module: "sand" },
  { kind: "momo", label: "Mobile money", hint: "T-Money, Flooz…", sourceType: "MOBILE_MONEY", module: "champagne" },
  { kind: "bank", label: "Banque", hint: "Courant ou épargne", sourceType: "BANK", module: "forest" },
  { kind: "other", label: "Autre devise", hint: "EUR, USD…", sourceType: "OTHER", module: "night" },
];

/** Currencies offered for « Autre devise ». The backend accepts any ISO 4217 code; this list keeps the choice short. */
export const OTHER_CURRENCIES = ["EUR", "USD", "GHS", "NGN", "XAF"] as const;

export interface Choice { kind: AccountKind; currency: string }

/** Names are deterministic so a retry finds what a previous attempt created. */
export function accountName(choice: Choice): string {
  if (choice.kind === "other") return `Compte en ${choice.currency}`;
  return ACCOUNT_KINDS.find((k) => k.kind === choice.kind)!.label;
}

const spec = (kind: AccountKind) => ACCOUNT_KINDS.find((k) => k.kind === kind)!;

export type Step =
  | { choice: Choice; action: "existing"; account: Account }
  | { choice: Choice; action: "create-account"; sourceId: string }
  | { choice: Choice; action: "create-source-and-account" };

/**
 * What to do for each ticked module, given what the backend already holds. Pure: no request, no arithmetic on money.
 * An existing active account with the same name and currency in a source of the same type counts as done.
 */
export function planAccounts(choices: readonly Choice[], accounts: readonly Account[], sources: readonly Source[]): Step[] {
  return choices.map((choice) => {
    const name = accountName(choice);
    const type = spec(choice.kind).sourceType;
    const account = accounts.find((a) => !a.archived && a.name === name && a.sourceType === type && a.currency === choice.currency);
    if (account) return { choice, action: "existing", account };
    const source = sources.find((s) => !s.archived && s.name === name && s.type === type);
    if (source?.id) return { choice, action: "create-account", sourceId: source.id };
    return { choice, action: "create-source-and-account" };
  });
}

export async function openSpace(defaultCurrency: string) {
  return unwrapPersonal(personalApi.POST("/api/v1/me/personal-space", { body: { defaultCurrency } }));
}

export async function listAccounts(spaceId: string) {
  return unwrapPersonal(personalApi.GET("/api/v1/organizations/{orgId}/accounts", { params: { path: { orgId: spaceId } } }));
}

/** Creates what is missing and returns the backend's accounts, in the order the person ticked them. */
export async function ensureAccounts(spaceId: string, choices: readonly Choice[]): Promise<Account[]> {
  const path = { orgId: spaceId };
  const [accounts, sources] = await Promise.all([
    listAccounts(spaceId),
    unwrapPersonal(personalApi.GET("/api/v1/organizations/{orgId}/sources", { params: { path } })),
  ]);
  const result: Account[] = [];
  // Sequential on purpose: a failure stops at a known point and the next attempt resumes from there.
  for (const step of planAccounts(choices, accounts, sources)) {
    if (step.action === "existing") { result.push(step.account); continue; }
    const name = accountName(step.choice);
    const sourceId = step.action === "create-account"
      ? step.sourceId
      : (await unwrapPersonal(personalApi.POST("/api/v1/organizations/{orgId}/sources", { params: { path }, body: { name, type: spec(step.choice.kind).sourceType } }))).id!;
    result.push(await unwrapPersonal(personalApi.POST("/api/v1/organizations/{orgId}/accounts", {
      params: { path }, body: { sourceId, name, currency: step.choice.currency },
    })));
  }
  return result;
}

export interface DeclarationIntent { accountId: string; balanceMinor: number; asOfDate: string; idempotencyKey: string }

export async function declareBalance(spaceId: string, intent: DeclarationIntent) {
  return unwrapPersonal(personalApi.POST("/api/v1/organizations/{orgId}/accounts/{accountId}/balance-declarations", {
    params: { path: { orgId: spaceId, accountId: intent.accountId }, header: { "Idempotency-Key": intent.idempotencyKey } },
    body: { balanceMinor: intent.balanceMinor, asOfDate: intent.asOfDate },
  }));
}

/** Today in Lomé (the backend refuses a declaration dated after its own today, Africa/Lome). */
export function todayInLome(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lome", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** « Trois modules : espèces, mobile money, banque. » — wording only, from the accounts the backend returned. */
export function modulesSentence(accounts: readonly Account[]): string {
  const words = ["Aucun module", "Un module", "Deux modules", "Trois modules", "Quatre modules"];
  const head = words[accounts.length] ?? `${accounts.length} modules`;
  const names = accounts.map((a) => (a.name ?? "").replace(/^Compte en /, "compte en ").replace(/^(Espèces|Mobile money|Banque)$/, (m) => m.toLowerCase()));
  return accounts.length === 0 ? `${head}.` : `${head} : ${names.join(", ")}.`;
}

/**
 * Adds one account after the arrival (Comptes › Ajouter). Reuses the active source of that type when there is one,
 * otherwise creates it. Not idempotent on the backend: the button is disabled while saving, and a retry after a lost
 * answer meets DUPLICATE_NAME instead of creating a second account.
 */
export async function addAccount(spaceId: string, input: { kind: AccountKind; name: string; currency: string }): Promise<Account> {
  const path = { orgId: spaceId };
  const type = spec(input.kind).sourceType;
  const sources = await unwrapPersonal(personalApi.GET("/api/v1/organizations/{orgId}/sources", { params: { path } }));
  const existing = sources.find((s) => !s.archived && s.type === type);
  const sourceId = existing?.id
    ?? (await unwrapPersonal(personalApi.POST("/api/v1/organizations/{orgId}/sources", { params: { path }, body: { name: spec(input.kind).label, type } }))).id!;
  return unwrapPersonal(personalApi.POST("/api/v1/organizations/{orgId}/accounts", { params: { path }, body: { sourceId, name: input.name.trim(), currency: input.currency } }));
}
