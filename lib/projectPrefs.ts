import { DEFAULT_TERMIN_THRESHOLD_IDR } from "@/lib/projectCashflow";

/**
 * Per-project settings that have no home in the API.
 *
 * The backend's project record exposes `contract_amount` (the value of the
 * contract) which is a different concept from the reimbursement termin
 * threshold, and it has no opening-balance field at all. Rather than smuggle
 * these numbers into a field that means something else, they live here as
 * client-side preferences.
 *
 * Trade-off worth knowing: this is per-browser, not per-account. Changing the
 * threshold on one device will not follow the user to another.
 */

const PREFIX = "dyva:prefs:";

export interface ProjectPrefs {
  /** Reimbursement termin target, in rupiah. */
  terminThreshold: number;
  /** Opening cash balance the running balance is measured from, in rupiah. */
  startingBalance: number;
}

const DEFAULTS: ProjectPrefs = {
  terminThreshold: DEFAULT_TERMIN_THRESHOLD_IDR,
  startingBalance: 0,
};

function keyFor(projectId: string): string {
  return `${PREFIX}${projectId}`;
}

function readRaw(projectId: string): Partial<ProjectPrefs> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(keyFor(projectId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    return parsed as Partial<ProjectPrefs>;
  } catch {
    return {};
  }
}

function numOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : fallback;
}

export function getProjectPrefs(projectId: string): ProjectPrefs {
  const raw = readRaw(projectId);
  return {
    terminThreshold: numOr(raw.terminThreshold, DEFAULTS.terminThreshold),
    startingBalance: numOr(raw.startingBalance, DEFAULTS.startingBalance),
  };
}

export function getTerminThreshold(projectId: string): number {
  return getProjectPrefs(projectId).terminThreshold;
}

export function saveProjectPrefs(
  projectId: string,
  patch: Partial<ProjectPrefs>
): void {
  if (typeof window === "undefined") return;
  try {
    const next = { ...getProjectPrefs(projectId), ...patch };
    window.localStorage.setItem(keyFor(projectId), JSON.stringify(next));
  } catch {
    // Quota or private mode — the in-memory value still works this session.
  }
}

export function clearProjectPrefs(projectId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(keyFor(projectId));
  } catch {
    // ignore
  }
}
