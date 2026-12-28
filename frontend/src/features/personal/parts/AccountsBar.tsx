import { SplitBar, type SplitPart } from "@/components/personal/SplitBar";
import { toBigInt } from "@/lib/formatting/money";
import { share } from "../analysis";
import type { AccountBalance, CurrencyTotal } from "../data";

const TONE: Record<string, SplitPart["tone"]> = { BANK: "bank", MOBILE_MONEY: "momo", CASH: "cash" };

/**
 * Each account's part of the backend's total for one currency, for drawing only. A negative balance has no part of a
 * whole: with one, nothing is drawn rather than something misleading.
 */
export function AccountsBar({ accounts, total }: { accounts: AccountBalance[]; total: CurrencyTotal }) {
  const own = accounts.filter((a) => a.currency === total.currency && a.basis === "DECLARED_PLUS_FLOWS" && a.estimatedBalanceMinor != null);
  const whole = toBigInt(total.estimatedBalanceMinor ?? 0);
  if (own.length < 2 || whole <= 0n || own.some((a) => toBigInt(a.estimatedBalanceMinor!) < 0n)) return null;
  return (
    <SplitBar parts={own.map((a) => ({ key: a.accountId!, label: a.accountName ?? "", tone: TONE[a.sourceType ?? ""] ?? "other", fraction: share(a.estimatedBalanceMinor!, whole) }))} />
  );
}
