export type TransactionKind = "inflow" | "outflow";
export type TransactionStatus = "realized" | "planned";

export function aggregateSeries(
  perProject: {
    realizedSeries: BalancePoint[];
    plannedSeries: BalancePoint[];
  }[]
): { realizedSeries: BalancePoint[]; plannedSeries: BalancePoint[] } {
  // Projects rarely share transaction dates, so the portfolio curve is built on
  // the union of dates with each project's balance carried forward. Summing only
  // the labels a project happens to have would under-count the portfolio.
  const allDates = new Set<string>();
  for (const proj of perProject) {
    for (const p of proj.realizedSeries) allDates.add(p.iso);
    for (const p of proj.plannedSeries) allDates.add(p.iso);
  }
  const ordered = [...allDates].sort();

  const realizedByDate = perProject.map(
    (proj) => new Map(proj.realizedSeries.map((p) => [p.iso, p.balance] as const))
  );
  const plannedByDate = perProject.map(
    (proj) => new Map(proj.plannedSeries.map((p) => [p.iso, p.balance] as const))
  );

  const realizedCarry = perProject.map(() => 0);
  const plannedCarry = perProject.map(() => 0);

  const realizedSeries: BalancePoint[] = [];
  const plannedSeries: BalancePoint[] = [];
  let hasRealized = false;
  let hasPlanned = false;

  for (const iso of ordered) {
    let realizedSum = 0;
    let plannedSum = 0;

    for (let i = 0; i < perProject.length; i++) {
      const realized = realizedByDate[i].get(iso);
      if (realized !== undefined) {
        realizedCarry[i] = realized;
        hasRealized = true;
      }
      const planned = plannedByDate[i].get(iso);
      if (planned !== undefined) {
        plannedCarry[i] = planned;
        hasPlanned = true;
      }
      realizedSum += realizedCarry[i];
      plannedSum += plannedCarry[i];
    }

    realizedSeries.push({ iso, date: formatChartDate(iso), balance: realizedSum });
    plannedSeries.push({ iso, date: formatChartDate(iso), balance: plannedSum });
  }

  return {
    realizedSeries: hasRealized ? realizedSeries : [],
    plannedSeries: hasPlanned ? plannedSeries : [],
  };
}

export interface AttachmentMeta {
  name: string;
  size: number;
  type: string;
  url: string;
}

export interface TransactionItem {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  kind: TransactionKind;
  status: TransactionStatus;
  amount: number; // positive IDR amount
  isTermin?: boolean;
  attachment?: AttachmentMeta;
}

export interface BalancePoint {
  /** Raw YYYY-MM-DD, used for ordering and for a real time axis. */
  iso: string;
  date: string;
  balance: number; // running cash balance in IDR
  terminSpike?: boolean;
}

/** "7 Nov" style axis label, the format the charts were already showing. */
export function formatChartDate(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
  });
}

/** Local calendar date as YYYY-MM-DD (never UTC, so "today" cannot slip a day). */
export function toLocalIsoDate(date: Date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export const DEFAULT_TERMIN_THRESHOLD_IDR = 20_000_000;
export const CURVE_EXPONENT = 0.6;

/**
 * Planned transactions whose date has already passed.
 *
 * A planned row dated in the past is not "upcoming" — it is a plan somebody
 * forgot to realize, and its money is missing from the realized curve. That is
 * the only thing worth interrupting the user about, so this is the one set of
 * rows the dashboard raises an alert for.
 *
 * Comparison is on the plain YYYY-MM-DD strings, which sort correctly by
 * design, so no Date parsing (and no timezone drift) is involved. `today` is
 * injectable so callers can pin it in tests.
 */
export function findOverduePlannedTransactions(
  transactions: TransactionItem[],
  today: string = toLocalIsoDate()
): TransactionItem[] {
  return transactions.filter(
    (tx) => tx.status === "planned" && tx.date < today
  );
}

export function slugifyProjectName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function toSoftCurve(value: number): number {
  const sign = Math.sign(value);
  return sign * Math.pow(Math.abs(value), CURVE_EXPONENT);
}

export function fromSoftCurve(scaled: number): number {
  const sign = Math.sign(scaled);
  return sign * Math.pow(Math.abs(scaled), 1 / CURVE_EXPONENT);
}

export function formatRupiah(value: number, signed = false): string {
  const rounded = Math.round(value);
  const formatted = new Intl.NumberFormat("id-ID").format(Math.abs(rounded));
  if (rounded === 0) return "Rp0";
  if (signed) {
    return `${rounded > 0 ? "+" : "-"}Rp${formatted}`;
  }
  return `${rounded < 0 ? "-" : ""}Rp${formatted}`;
}

export function formatCompactRupiah(value: number, signed = false): string {
  const rounded = Math.round(value);
  if (rounded === 0) return "Rp0";
  const abs = Math.abs(rounded);
  const prefix = signed ? (rounded > 0 ? "+" : "-") : rounded < 0 ? "-" : "";

  if (abs >= 1_000_000_000) {
    return `${prefix}Rp${(abs / 1_000_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (abs >= 1_000_000) {
    return `${prefix}Rp${(abs / 1_000_000).toFixed(1).replace(/\.0$/, "")}jt`;
  }
  if (abs >= 1_000) {
    return `${prefix}Rp${Math.round(abs / 1_000)}rb`;
  }
  return `${prefix}Rp${abs}`;
}

export function buildSeriesFromTransactions(
  startingBalance: number,
  transactions: TransactionItem[]
): {
  realizedSeries: BalancePoint[];
  plannedSeries: BalancePoint[];
} {
  const sorted = [...transactions].sort((a, b) => a.date.localeCompare(b.date));

  // Two independent balances. A planned outflow must never reduce the realized
  // curve, otherwise "Kas Saat Ini" drops for money that was only budgeted.
  let realizedRunning = startingBalance;
  let projectedRunning = startingBalance;

  const realizedSeries: BalancePoint[] = [];
  const plannedSeries: BalancePoint[] = [];

  for (const tx of sorted) {
    const signedDelta = tx.kind === "inflow" ? tx.amount : -tx.amount;
    projectedRunning += signedDelta;

    const isSpike = Boolean(tx.isTermin && tx.kind === "inflow");

    if (tx.status === "realized") {
      realizedRunning += signedDelta;
      realizedSeries.push({
        iso: tx.date,
        date: formatChartDate(tx.date),
        balance: realizedRunning,
        terminSpike: isSpike,
      });
    }

    // The planned curve is the forecast *cumulative* position, so realized
    // transactions feed it too â€” it continues the story rather than restarting.
    plannedSeries.push({
      iso: tx.date,
      date: formatChartDate(tx.date),
      balance: projectedRunning,
      terminSpike: isSpike,
    });
  }

  return { realizedSeries, plannedSeries };
}

/**
 * Shared chart payload so every cashflow chart tells the same story.
 *
 * - The realized line spans `[first..today]`: flat before the first realized
 *   transaction, flat after the last one, so it reads as a cash position.
 * - The projected line spans the whole range and is dashed from today onward.
 * - The two share a value at `today`, so the "Kas Saat Ini" figure is the same
 *   number on both lines instead of an unexplained jump.
 */
export function buildChartSeries(
  realizedSeries: BalancePoint[],
  plannedSeries: BalancePoint[],
  startingBalance: number,
  options: { todayIso?: string } = {}
): {
  labels: string[];
  realized: (number | null)[];
  projected: (number | null)[];
  todayIndex: number | null;
  /** First index where the forecast departs from realized cash, or null. */
  divergenceIndex: number | null;
} {
  const todayIso = options.todayIso ?? toLocalIsoDate();

  // Realized points only exist on dates that carry a realized transaction.
  const realizedByIso = new Map(realizedSeries.map((p) => [p.iso, p] as const));
  const projectedByIso = new Map(plannedSeries.map((p) => [p.iso, p.balance] as const));

  const realizedUpTo = realizedSeries.filter((p) => p.iso <= todayIso);
  const firstRealizedIso = realizedUpTo[0]?.iso ?? null;

  // Axis = every date either series touches, plus today so the marker always
  // lands on a real tick.
  const isoSet = new Set<string>([
    ...realizedSeries.map((p) => p.iso),
    ...plannedSeries.map((p) => p.iso),
    todayIso,
  ]);
  const isos = [...isoSet].sort();

  const labels: string[] = [];
  const realized: (number | null)[] = [];
  const projected: (number | null)[] = [];
  let realizedCarry = startingBalance;
  let projectedCarry: number | null = null;

  for (const iso of isos) {
    labels.push(formatChartDate(iso));

    const realizedPoint = realizedByIso.get(iso);

    // Advance the realized carry only with rows at or before this date, so a
    // later realized transaction can never leak backwards into an earlier gap.
    if (realizedPoint && iso <= todayIso) realizedCarry = realizedPoint.balance;

    // Before the first realized row there is no cash history to draw; after
    // today the line stops so the future reads as forecast only.
    const realizedVisible =
      firstRealizedIso !== null && iso >= firstRealizedIso && iso <= todayIso;
    if (realizedVisible) {
      realized.push(realizedCarry);
    } else {
      realized.push(null);
    }

    // Carry the last known projection forward so the dashed line stays
    // continuous across dates that have no transaction of their own (today, for
    // instance, is added to the axis but may not carry a row).
    const projectedPoint = projectedByIso.get(iso);
    if (projectedPoint !== undefined) projectedCarry = projectedPoint;
    projected.push(projectedCarry);
  }

  // Divergence = first date where actual cash and the forecast disagree. Only
  // dates carrying both values can be compared, which by construction means
  // dates up to today: past this point the realized line has stopped.
  let divergenceIndex: number | null = null;
  for (let i = 0; i < isos.length; i++) {
    const actual = realized[i];
    const forecast = projected[i];
    if (actual === null || forecast === null) continue;
    if (Math.abs(actual - forecast) > 0.5) {
      divergenceIndex = i;
      break;
    }
  }

  return {
    labels,
    realized,
    projected,
    todayIndex: isos.indexOf(todayIso),
    divergenceIndex,
  };
}

export function calculateRunningBalancesById(
  startingBalance: number,
  transactions: TransactionItem[]
): Map<string, number> {
  const sorted = [...transactions].sort((a, b) => a.date.localeCompare(b.date));
  let running = startingBalance;
  const balances = new Map<string, number>();

  for (const tx of sorted) {
    running += tx.kind === "inflow" ? tx.amount : -tx.amount;
    balances.set(tx.id, running);
  }

  return balances;
}
