import { apiRequest } from "@/lib/api";
import type { TransactionItem } from "@/lib/projectCashflow";

/**
 * Shape returned by GET /projects/{id}/transactions.
 *
 * The endpoint only supports page/limit — there are no server-side filters and
 * no "all rows" mode — so every consumer has to walk the pages itself.
 */
export interface BackendTransaction {
  transaction_id: string;
  transaction_date: string;
  description: string | null;
  amount: number;
  direction: "in" | "out" | string;
  stage: "realized" | "planned" | string;
  termin_id?: string | null;
  has_file?: boolean;
}

const PAGE_SIZE = 100;

// Backstop so a misbehaving API cannot spin forever. 50 * 100 = 5000 rows.
const MAX_PAGES = 50;

/**
 * Fetch ALL transactions for a project, following pagination to the end.
 *
 * This exists because more than one screen needs the full ledger: the project
 * page derives its chart, running balance and termin progress from it, and the
 * dashboard does exactly the same for every project it lists. Fetching a single
 * page in one place and paginating in the other made the two screens disagree
 * once a project passed one page of rows — silently, because a truncated ledger
 * still renders as a perfectly plausible chart.
 */
export async function fetchAllProjectTransactions(
  projectId: string | number
): Promise<BackendTransaction[]> {
  const collected: BackendTransaction[] = [];
  let page = 1;
  let total = 0;

  while (true) {
    const res = await apiRequest<{
      items?: BackendTransaction[];
      total?: number;
    }>(`/projects/${projectId}/transactions?page=${page}&limit=${PAGE_SIZE}`);

    const items = res.items ?? [];
    total = res.total ?? items.length;
    collected.push(...items);

    if (items.length === 0 || collected.length >= total || page >= MAX_PAGES) break;
    page += 1;
  }

  return collected;
}

/** Map the API row onto the client-side ledger model. */
export function mapTransaction(t: BackendTransaction): TransactionItem {
  return {
    id: t.transaction_id,
    date: t.transaction_date,
    title: t.description || "Tanpa deskripsi",
    amount: t.amount,
    kind: t.direction === "in" ? "inflow" : "outflow",
    status: t.stage === "realized" ? "realized" : "planned",
    isTermin: !!t.termin_id,
    attachment: t.has_file
      ? { name: "Lampiran", size: 0, type: "", url: "" }
      : undefined,
  };
}

/** Convenience wrapper: the full ledger, already mapped for the UI. */
export async function fetchProjectLedger(
  projectId: string | number
): Promise<TransactionItem[]> {
  const rows = await fetchAllProjectTransactions(projectId);
  return rows.map(mapTransaction);
}
