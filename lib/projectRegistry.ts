import {
  DEFAULT_TERMIN_THRESHOLD_IDR,
  generateDummyTransactions,
  getProjectSessionStorageKey,
  slugifyProjectName,
  type ProjectCashflowSessionData,
} from "@/lib/projectCashflow";

export interface ProjectRecord {
  slug: string;
  name: string;
  description?: string;
  createdAt: number;
}

const REGISTRY_KEY = "dyva:projects";

const DEFAULT_PROJECTS: ProjectRecord[] = [
  {
    slug: slugifyProjectName("Opening Kopdes Keputih"),
    name: "Opening Kopdes Keputih",
    description: "",
    createdAt: 0,
  },
  {
    slug: slugifyProjectName("Kunjungan KDM ke ITS"),
    name: "Kunjungan KDM ke ITS",
    description: undefined,
    createdAt: 1,
  },
];

export function loadProjects(): ProjectRecord[] {
  if (typeof window === "undefined") return DEFAULT_PROJECTS;
  try {
    const raw = window.localStorage.getItem(REGISTRY_KEY);
    if (!raw) {
      window.localStorage.setItem(REGISTRY_KEY, JSON.stringify(DEFAULT_PROJECTS));
      return DEFAULT_PROJECTS;
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return DEFAULT_PROJECTS;
    const seen = new Set<string>();
    const cleaned: ProjectRecord[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const r = item as Partial<ProjectRecord>;
      if (typeof r.name !== "string" || !r.name.trim()) continue;
      const slug =
        typeof r.slug === "string" && r.slug.trim()
          ? r.slug
          : slugifyProjectName(r.name);
      if (!slug || seen.has(slug)) continue;
      seen.add(slug);
      cleaned.push({
        slug,
        name: r.name.trim(),
        description:
          typeof r.description === "string" ? r.description : undefined,
        createdAt:
          typeof r.createdAt === "number" ? r.createdAt : Date.now(),
      });
    }
    return cleaned.length > 0 ? cleaned : DEFAULT_PROJECTS;
  } catch {
    return DEFAULT_PROJECTS;
  }
}

export function saveProjects(projects: ProjectRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(REGISTRY_KEY, JSON.stringify(projects));
  } catch {
    // ignore
  }
}

export function makeProjectSlug(name: string, existing: ProjectRecord[]): string {
  const base = slugifyProjectName(name) || "project";
  if (!existing.some((p) => p.slug === base)) return base;
  let n = 2;
  while (existing.some((p) => p.slug === `${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

/** Writes a deterministic seeded session entry for a project slug. */
export function seedProjectSession(slug: string, name: string): void {
  if (typeof window === "undefined") return;
  const seeded = generateDummyTransactions(name);
  const payload: ProjectCashflowSessionData = {
    startingBalance: seeded.startingBalance,
    transactions: seeded.transactions,
    terminThreshold: DEFAULT_TERMIN_THRESHOLD_IDR,
  };
  try {
    window.sessionStorage.setItem(
      getProjectSessionStorageKey(slug),
      JSON.stringify(payload)
    );
  } catch {
    // ignore
  }
}

export function projectHasSessionData(slug: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.sessionStorage.getItem(getProjectSessionStorageKey(slug));
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { transactions?: unknown };
    return Array.isArray(parsed.transactions) && parsed.transactions.length > 0;
  } catch {
    return false;
  }
}

export function clearProjectSession(slug: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(getProjectSessionStorageKey(slug));
  } catch {
    // ignore
  }
}