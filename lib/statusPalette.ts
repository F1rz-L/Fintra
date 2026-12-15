/**
 * Status colours shared by the cashflow charts and the transaction ledger.
 *
 * Chart.js paints onto a canvas, so it cannot read CSS variables or Tailwind
 * classes. Keeping the raw values here lets the charts and the DOM agree on one
 * palette instead of drifting apart. The JSX side uses the matching Tailwind
 * utilities named in the comments below.
 */
export const STATUS_PALETTE = {
  /** Realized cash — emerald. DOM uses `success` / `emerald-*`. */
  realized: {
    line: "rgb(16, 185, 129)", // emerald-500
    fillAbove: "rgba(16, 185, 129, 0.1)",
    fillBelow: "rgba(244, 63, 94, 0.14)",
  },
  /** Planned cash — magenta. DOM uses `fuchsia-*` (600 line, 700 text). */
  planned: {
    line: "rgb(192, 38, 211)", // fuchsia-600
    fillAbove: "rgba(192, 38, 211, 0.1)",
    fillBelow: "rgba(244, 63, 94, 0.1)",
  },
} as const;
