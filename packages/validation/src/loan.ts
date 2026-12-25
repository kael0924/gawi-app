/**
 * Fixed-payment (annuity) loan schedule in integer centavos.
 * Monthly rate = annual / 12. Each payment's interest is rounded to the centavo; the last payment
 * absorbs the remainder so the balance ends at exactly zero.
 */
export type LoanRow = { n: number; due: string; payment: number; principal: number; interest: number; balance: number };

export function monthlyPayment(principal: number, annualRateBp: number, months: number) {
  if (months <= 0) return principal;
  const r = annualRateBp / 10000 / 12;
  if (r === 0) return Math.ceil(principal / months);
  return Math.round((principal * r) / (1 - (1 + r) ** -months));
}

/** Same day each month, clamped to the month's last day (Jan 31 → Feb 28). */
export function addMonthsClamped(day: string, n: number) {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first.toISOString().slice(0, 10);
}

export function loanSchedule(principal: number, annualRateBp: number, months: number, firstDue: string): LoanRow[] {
  const r = annualRateBp / 10000 / 12;
  const pay = monthlyPayment(principal, annualRateBp, months);
  const rows: LoanRow[] = [];
  let balance = principal;
  for (let n = 1; n <= months; n++) {
    const interest = Math.round(balance * r);
    let principalPart = Math.min(pay - interest, balance);
    if (n === months) principalPart = balance;
    balance -= principalPart;
    rows.push({
      n,
      due: addMonthsClamped(firstDue, n - 1),
      payment: principalPart + interest,
      principal: principalPart,
      interest,
      balance,
    });
    if (balance <= 0) break;
  }
  return rows;
}
