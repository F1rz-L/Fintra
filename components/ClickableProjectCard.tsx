"use client";

import React from "react";
import Link from "next/link";
import Project from "@/components/Project";
import {
  DEFAULT_TERMIN_THRESHOLD_IDR,
  type BalancePoint,
  type TransactionItem,
} from "@/lib/projectCashflow";

interface ClickableProjectCardProps {
  slug: string;
  name: string;
  description?: string;
  realizedSeries?: BalancePoint[];
  plannedSeries?: BalancePoint[];
  terminTargetIdr?: number;
  transactions?: TransactionItem[];
}

export default function ClickableProjectCard({
  slug,
  name,
  description,
  realizedSeries,
  plannedSeries,
  terminTargetIdr = DEFAULT_TERMIN_THRESHOLD_IDR,
  transactions,
}: ClickableProjectCardProps) {
  const href = `/projects/${encodeURIComponent(slug)}?name=${encodeURIComponent(
    name
  )}`;

  return (
    <div className="relative rounded-box transition-transform active:scale-[0.99] touch-manipulation">
      <Link
        href={href}
        aria-label={`Buka ${name}`}
        className="block w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-box"
      >
        <div className="pointer-events-none">
          <Project
            name={name}
            description={description}
            realizedSeries={realizedSeries}
            plannedSeries={plannedSeries}
            terminTargetIdr={terminTargetIdr}
            transactions={transactions}
          />
        </div>
      </Link>
    </div>
  );
}
