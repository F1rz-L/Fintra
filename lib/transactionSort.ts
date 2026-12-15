import type { TransactionItem } from "@/lib/projectCashflow";

/**
 * Sort keys for the transaction ledger.
 *
 * This lives in its own module rather than inline in the page because the sort
 * has to be applied to the WHOLE ledger before pagination slices it. Sorting the
 * visible page only would reorder 25 rows out of hundreds and look like a bug.
 */
export const SORT_OPTIONS = [
  { value: "date-desc", label: "Tanggal terbaru" },
  { value: "date-asc", label: "Tanggal terlama" },
  { value: "amount-desc", label: "Nominal terbesar" },
  { value: "amount-asc", label: "Nominal terkecil" },
  { value: "title-asc", label: "Nama A–Z" },
] as const;

export type TransactionSort = (typeof SORT_OPTIONS)[number]["value"];

/** Newest first: the unit of the list is a cash movement, not a story. */
export const DEFAULT_TRANSACTION_SORT: TransactionSort = "date-desc";

/**
 * Returns a new sorted array; never mutates the input.
 *
 * Every comparator falls back to the id so the order is fully deterministic.
 * Many rows share a date, and without a tiebreaker their relative order would
 * depend on whatever order the API happened to return — which shifts between
 * refetches and makes rows appear to jump while the user is reading them.
 */
export function sortTransactions(
  transactions: TransactionItem[],
  sort: TransactionSort
): TransactionItem[] {
  const byId = (a: TransactionItem, b: TransactionItem) =>
    a.id.localeCompare(b.id);

  const sorted = [...transactions];

  switch (sort) {
    case "date-asc":
      sorted.sort((a, b) => a.date.localeCompare(b.date) || byId(a, b));
      break;
    case "amount-desc":
      sorted.sort((a, b) => b.amount - a.amount || byId(a, b));
      break;
    case "amount-asc":
      sorted.sort((a, b) => a.amount - b.amount || byId(a, b));
      break;
    case "title-asc":
      sorted.sort(
        (a, b) => a.title.localeCompare(b.title, "id") || byId(a, b)
      );
      break;
    case "date-desc":
    default:
      sorted.sort((a, b) => b.date.localeCompare(a.date) || byId(a, b));
      break;
  }

  return sorted;
}
