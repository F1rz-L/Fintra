export type TransactionKind = "inflow" | "outflow";
export type TransactionStatus = "realized" | "planned";

export function aggregateSeries(
  perProject: {
    realizedSeries: BalancePoint[];
    plannedSeries: BalancePoint[];
  }[]
): { realizedSeries: BalancePoint[]; plannedSeries: BalancePoint[] } {
  // Aggregate by the formatted date label. Summing balance snapshots per label
  // gives a "portfolio cash position" curve that mirrors the per-project charts.
  const realizedByLabel = new Map<string, number>();
  const plannedByLabel = new Map<string, number>();
  const order: string[] = [];

  const touch = (label: string) => {
    if (!realizedByLabel.has(label) && !plannedByLabel.has(label)) {
      order.push(label);
    }
  };

  for (const proj of perProject) {
    for (const p of proj.realizedSeries) {
      touch(p.date);
      realizedByLabel.set(p.date, (realizedByLabel.get(p.date) ?? 0) + p.balance);
    }
    for (const p of proj.plannedSeries) {
      touch(p.date);
      plannedByLabel.set(p.date, (plannedByLabel.get(p.date) ?? 0) + p.balance);
    }
  }

  // Preserve encounter order — per-project series are already chronological.
  const realizedSeries: BalancePoint[] = [];
  const plannedSeries: BalancePoint[] = [];

  for (const label of order) {
    if (realizedByLabel.has(label)) {
      realizedSeries.push({ date: label, balance: realizedByLabel.get(label)! });
    }
  }
  for (const label of order) {
    if (plannedByLabel.has(label)) {
      plannedSeries.push({ date: label, balance: plannedByLabel.get(label)! });
    }
  }

  return { realizedSeries, plannedSeries };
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
  date: string;
  balance: number; // running cash balance in IDR
  terminSpike?: boolean;
}

export interface ProjectCashflowSessionData {
  startingBalance: number;
  transactions: TransactionItem[];
  terminThreshold?: number;
}

export const DEFAULT_TERMIN_THRESHOLD_IDR = 20_000_000;
export const MAX_REALIZED_SPIKES = 4;
export const CURVE_EXPONENT = 0.6;
export const MAX_INLINE_FILE_BYTES = 1_500_000;

export function slugifyProjectName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function seededRandom(seed: number, step: number): number {
  const combined = (seed ^ Math.imul(step + 1, 0x9e3779b1)) >>> 0;
  const x = Math.sin(combined * 0.000129898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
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

  let running = startingBalance;
  const realizedSeries: BalancePoint[] = [];
  const plannedSeries: BalancePoint[] = [];

  for (const tx of sorted) {
    const signedDelta = tx.kind === "inflow" ? tx.amount : -tx.amount;
    running += signedDelta;

    const formattedDate = new Date(`${tx.date}T00:00:00`).toLocaleDateString(
      "id-ID",
      { day: "numeric", month: "short" }
    );

    const point: BalancePoint = {
      date: formattedDate,
      balance: running,
      terminSpike: Boolean(tx.isTermin && tx.kind === "inflow"),
    };

    if (tx.status === "realized") {
      realizedSeries.push(point);
    } else {
      plannedSeries.push(point);
    }
  }

  return { realizedSeries, plannedSeries };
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

export function generateDummyBalanceSeries(
  seedKey: string,
  count = 100,
  realizedCount = 60,
  terminThresholdIdr = DEFAULT_TERMIN_THRESHOLD_IDR
): {
  realizedSeries: BalancePoint[];
  plannedSeries: BalancePoint[];
} {
  const seed = hashString(seedKey || "projek-default");
  const realizedSeries: BalancePoint[] = [];
  const plannedSeries: BalancePoint[] = [];

  const startOffsetDays = Math.floor(seededRandom(seed, 9001) * 45);
  const startDate = new Date(2026, 4, 15 + startOffsetDays);
  const current = new Date(startDate);

  let balance =
    Math.round((26_000_000 + seededRandom(seed, 9002) * 34_000_000) / 100_000) *
    100_000;
  let realizedSpikesUsed = 0;
  let remainingCooldown = 0;
  let spikeArmed = false;

  for (let i = 0; i < count; i++) {
    const r1 = seededRandom(seed, i * 4 + 1);
    const r2 = seededRandom(seed, i * 4 + 2);
    const r3 = seededRandom(seed, i * 4 + 3);
    const r4 = seededRandom(seed, i * 4 + 4);

    const dayStep = r1 < 0.34 ? 1 : r1 < 0.76 ? 2 : 3;
    current.setDate(current.getDate() + dayStep);

    const dateLabel = current.toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
    });

    const isRealized = i < realizedCount;
    let isTerminSpike = false;

    if (isRealized && spikeArmed) {
      const terminPayout = 22_000_000 + r2 * 40_000_000;
      balance = Math.round((balance + terminPayout) / 100_000) * 100_000;
      spikeArmed = false;
      realizedSpikesUsed += 1;
      remainingCooldown = 6 + Math.floor(r3 * 8);
      isTerminSpike = true;
    } else {
      const baseOutflow =
        r1 < 0.25
          ? 300_000 + r2 * 1_200_000
          : r1 < 0.78
          ? 1_300_000 + r2 * 4_800_000
          : 5_000_000 + r2 * 8_000_000;

      const extraExpense = r4 > 0.76 ? 1_100_000 + r3 * 4_500_000 : 0;
      const smallInflow = r3 < 0.16 ? 500_000 + r4 * 2_600_000 : 0;

      balance =
        Math.round((balance - baseOutflow - extraExpense + smallInflow) / 100_000) *
        100_000;

      if (remainingCooldown > 0) {
        remainingCooldown -= 1;
      }

      const belowTerminThreshold = balance < terminThresholdIdr;
      const stepsLeftInRealized = realizedCount - i;
      const spikesNeeded = Math.max(0, 3 - realizedSpikesUsed);
      const forceTriggerForMinimum =
        spikesNeeded > 0 && stepsLeftInRealized <= spikesNeeded * 4;

      if (
        isRealized &&
        realizedSpikesUsed < MAX_REALIZED_SPIKES &&
        remainingCooldown === 0 &&
        belowTerminThreshold &&
        (forceTriggerForMinimum || r2 > 0.35)
      ) {
        spikeArmed = true;
      }
    }

    const point: BalancePoint = {
      date: dateLabel,
      balance,
      terminSpike: isTerminSpike,
    };

    if (isRealized) {
      realizedSeries.push(point);
    } else {
      plannedSeries.push(point);
    }
  }

  return { realizedSeries, plannedSeries };
}

export function getProjectSessionStorageKey(slug: string): string {
  return `project-cashflow:${slug}`;
}

export function loadProjectSessionData(
  slug: string,
  fallback: ProjectCashflowSessionData
): ProjectCashflowSessionData {
  if (typeof window === "undefined") return fallback;

  try {
    const raw = window.sessionStorage.getItem(getProjectSessionStorageKey(slug));
    if (!raw) return fallback;

    const parsed = JSON.parse(raw) as Partial<ProjectCashflowSessionData>;
    if (!Array.isArray(parsed.transactions)) return fallback;

    return {
      startingBalance:
        typeof parsed.startingBalance === "number"
          ? parsed.startingBalance
          : fallback.startingBalance,
      transactions: parsed.transactions,
      terminThreshold:
        typeof parsed.terminThreshold === "number"
          ? parsed.terminThreshold
          : fallback.terminThreshold ?? DEFAULT_TERMIN_THRESHOLD_IDR,
    };
  } catch {
    return fallback;
  }
}

export function saveProjectSessionData(
  slug: string,
  data: ProjectCashflowSessionData
): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      getProjectSessionStorageKey(slug),
      JSON.stringify(data)
    );
    window.dispatchEvent(
      new CustomEvent("project-cashflow:updated", { detail: { slug } })
    );
  } catch (err) {
    console.warn("Failed to save project cashflow to sessionStorage:", err);
  }
}
export function clearProjectSessionData(slug: string): void {
  if (typeof window === "undefined") return;

  try {
    window.sessionStorage.removeItem(getProjectSessionStorageKey(slug));
  } catch (err) {
    console.warn("Failed to clear project cashflow from sessionStorage:", err);
  }
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Failed to encode file as data URL"));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error("File read failed"));
    reader.readAsDataURL(file);
  });
}

export function generateDummyTransactions(
  projectName: string,
  totalCount = 80,
  realizedCount = 50,
  terminThresholdIdr = DEFAULT_TERMIN_THRESHOLD_IDR
): { startingBalance: number; transactions: TransactionItem[] } {
  const normalizedKey = slugifyProjectName(projectName) || "projek-default";
  const seed = hashString(normalizedKey);
  const startingBalance =
    Math.round((26_000_000 + seededRandom(seed, 9002) * 34_000_000) / 100_000) *
    100_000;

  const startOffsetDays = Math.floor(seededRandom(seed, 9001) * 45);
  const current = new Date(2026, 4, 15 + startOffsetDays);

  let running = startingBalance;
  let spikesUsed = 0;
  let cooldown = 0;
  let spikeArmed = false;

  const transactions: TransactionItem[] = [];

  for (let i = 0; i < totalCount; i++) {
    const r1 = seededRandom(seed, i * 4 + 1);
    const r2 = seededRandom(seed, i * 4 + 2);
    const r3 = seededRandom(seed, i * 4 + 3);
    const r4 = seededRandom(seed, i * 4 + 4);

    const dayStep = r1 < 0.34 ? 1 : r1 < 0.76 ? 2 : 3;
    current.setDate(current.getDate() + dayStep);

    const yyyy = current.getFullYear();
    const mm = String(current.getMonth() + 1).padStart(2, "0");
    const dd = String(current.getDate()).padStart(2, "0");
    const isoDate = `${yyyy}-${mm}-${dd}`;

    const isRealized = i < realizedCount;
    const status = isRealized ? "realized" : "planned";

    if (isRealized && spikeArmed) {
      const payout =
        Math.round((22_000_000 + r2 * 40_000_000) / 100_000) * 100_000;
      running += payout;
      spikeArmed = false;
      spikesUsed += 1;
      cooldown = 6 + Math.floor(r3 * 8);

      transactions.push({
        id: `seed-${seed}-${i}`,
        date: isoDate,
        title: `Pencairan Termin #${spikesUsed}`,
        kind: "inflow",
        status,
        amount: payout,
        isTermin: true,
      });
      continue;
    }

    const useInflow = r3 < 0.16;
    const rawAmount = useInflow
      ? 500_000 + r4 * 2_600_000
      : (r1 < 0.25
          ? 300_000 + r2 * 1_200_000
          : r1 < 0.78
          ? 1_300_000 + r2 * 4_800_000
          : 5_000_000 + r2 * 8_000_000) + (r4 > 0.76 ? 1_100_000 + r3 * 4_500_000 : 0);

    const amount = Math.max(100_000, Math.round(rawAmount / 100_000) * 100_000);
    running += useInflow ? amount : -amount;

    if (cooldown > 0) cooldown -= 1;

    const stepsLeft = realizedCount - i;
    const spikesNeeded = Math.max(0, 3 - spikesUsed);
    const forceTrigger = spikesNeeded > 0 && stepsLeft <= spikesNeeded * 4;

    if (
      isRealized &&
      spikesUsed < MAX_REALIZED_SPIKES &&
      cooldown === 0 &&
      running < terminThresholdIdr &&
      (forceTrigger || r2 > 0.35)
    ) {
      spikeArmed = true;
    }

    transactions.push({
      id: `seed-${seed}-${i}`,
      date: isoDate,
      title: useInflow ? "Kas Masuk Operasional" : "Belanja & Operasional",
      kind: useInflow ? "inflow" : "outflow",
      status,
      amount,
    });
  }

  return { startingBalance, transactions };
}