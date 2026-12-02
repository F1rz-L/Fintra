"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import ClickableProjectCard from "@/components/ClickableProjectCard";
import {
  ProjectFormModal,
  type ProjectFormValues,
} from "@/components/ProjectFormModal";
import { PortfolioDashboard } from "@/components/PortfolioDashboard";
import {
  aggregateSeries,
  buildSeriesFromTransactions,
  DEFAULT_TERMIN_THRESHOLD_IDR,
  generateDummyTransactions,
  loadProjectSessionData,
  type BalancePoint,
  type TransactionItem,
} from "@/lib/projectCashflow";
import {
  clearProjectSession,
  loadProjects,
  makeProjectSlug,
  projectHasSessionData,
  saveProjects,
  seedProjectSession,
  type ProjectRecord,
} from "@/lib/projectRegistry";

interface CustomProjectState {
  transactions: TransactionItem[];
  realizedSeries: BalancePoint[];
  plannedSeries: BalancePoint[];
  terminThreshold: number;
}

interface CustomStateMap {
  [slug: string]: CustomProjectState;
}

type ModalState =
  | { mode: "closed" }
  | { mode: "create"; values: ProjectFormValues }
  | { mode: "edit"; project: ProjectRecord; values: ProjectFormValues };

export default function ProjectsHomePage() {
  const [projects, setProjects] = useState<ProjectRecord[]>(() => loadProjects());
  const [customStateBySlug, setCustomStateBySlug] = useState<CustomStateMap>({});
  const [modal, setModal] = useState<ModalState>({ mode: "closed" });
  const [pendingDelete, setPendingDelete] = useState<ProjectRecord | null>(null);

  const pathname = usePathname();

  useEffect(() => {
    setProjects(loadProjects());
  }, []);

  const syncSessionOverrides = useCallback(() => {
    const nextMap: CustomStateMap = {};

    for (const proj of projects) {
      const raw =
        typeof window !== "undefined"
          ? window.sessionStorage.getItem(`project-cashflow:${proj.slug}`)
          : null;

      if (raw) {
        const loaded = loadProjectSessionData(proj.slug, {
          startingBalance: 0,
          transactions: [],
          terminThreshold: DEFAULT_TERMIN_THRESHOLD_IDR,
        });

        const built = buildSeriesFromTransactions(
          loaded.startingBalance,
          loaded.transactions
        );

        if (
          built.realizedSeries.length > 0 ||
          built.plannedSeries.length > 0
        ) {
          nextMap[proj.slug] = {
            transactions: loaded.transactions,
            realizedSeries: built.realizedSeries,
            plannedSeries: built.plannedSeries,
            terminThreshold:
              loaded.terminThreshold ?? DEFAULT_TERMIN_THRESHOLD_IDR,
          };
        }
      }
    }

    setCustomStateBySlug(nextMap);
  }, [projects]);

  useEffect(() => {
    syncSessionOverrides();
    window.addEventListener("focus", syncSessionOverrides);
    window.addEventListener(
      "project-cashflow:updated",
      syncSessionOverrides as EventListener
    );
    return () => {
      window.removeEventListener("focus", syncSessionOverrides);
      window.removeEventListener(
        "project-cashflow:updated",
        syncSessionOverrides as EventListener
      );
    };
  }, [syncSessionOverrides, pathname]);

  const persistProjects = (next: ProjectRecord[]) => {
    setProjects(next);
    saveProjects(next);
  };

  const openCreate = () => {
    setModal({
      mode: "create",
      values: { name: "", description: "", seed: true },
    });
  };

  const openEdit = (project: ProjectRecord) => {
    setModal({
      mode: "edit",
      project,
      values: {
        name: project.name,
        description: project.description ?? "",
        seed: false,
      },
    });
  };

  const handleCreate = (values: ProjectFormValues) => {
    const slug = makeProjectSlug(values.name, projects);
    const next: ProjectRecord = {
      slug,
      name: values.name,
      description: values.description || undefined,
      createdAt: Date.now(),
    };
    persistProjects([...projects, next]);
    if (values.seed) seedProjectSession(slug, values.name);
    setModal({ mode: "closed" });
  };

  const handleEdit = (project: ProjectRecord, values: ProjectFormValues) => {
    const next: ProjectRecord = {
      ...project,
      name: values.name,
      description: values.description || undefined,
    };
    persistProjects(projects.map((p) => (p.slug === project.slug ? next : p)));
    if (values.seed && !projectHasSessionData(project.slug)) {
      seedProjectSession(project.slug, values.name);
    }
    setModal({ mode: "closed" });
  };

  const handleDeleteConfirmed = () => {
    if (!pendingDelete) return;
    clearProjectSession(pendingDelete.slug);
    persistProjects(projects.filter((p) => p.slug !== pendingDelete.slug));
    setPendingDelete(null);
  };

  const modalNode = useMemo(() => {
    if (modal.mode === "closed") return null;
    const isEdit = modal.mode === "edit";
    const seedDisabled = isEdit
      ? projectHasSessionData(modal.project.slug)
      : false;

    return (
      <ProjectFormModal
        open
        mode={modal.mode}
        initialValues={modal.values}
        seedToggleDisabled={seedDisabled}
        onCancel={() => setModal({ mode: "closed" })}
        onSubmit={(values) => {
          if (modal.mode === "create") handleCreate(values);
          else if (modal.mode === "edit") handleEdit(modal.project, values);
        }}
      />
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modal, projects]);

  const portfolioProjects = useMemo(() => {
    return projects.map((proj) => {
      const override = customStateBySlug[proj.slug];
      if (override) {
        return {
          slug: proj.slug,
          name: proj.name,
          transactions: override.transactions,
          realizedSeries: override.realizedSeries,
          plannedSeries: override.plannedSeries,
          terminThreshold: override.terminThreshold,
        };
      }

      const seeded = generateDummyTransactions(proj.name);
      const built = buildSeriesFromTransactions(
        seeded.startingBalance,
        seeded.transactions
      );

      return {
        slug: proj.slug,
        name: proj.name,
        transactions: seeded.transactions,
        realizedSeries: built.realizedSeries,
        plannedSeries: built.plannedSeries,
        terminThreshold: DEFAULT_TERMIN_THRESHOLD_IDR,
      };
    });
  }, [projects, customStateBySlug]);

  const portfolioAggregate = useMemo(
    () =>
      aggregateSeries(
        portfolioProjects.map((p) => ({
          realizedSeries: p.realizedSeries,
          plannedSeries: p.plannedSeries,
        }))
      ),
    [portfolioProjects]
  );

  return (
    <main className="max-w-5xl mx-auto p-4 md:p-6 space-y-6 pb-28">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">
          Dyva Financial Tracker
        </h1>
      </div>

      <PortfolioDashboard
        projects={portfolioProjects.map((p) => ({
          slug: p.slug,
          name: p.name,
          realizedSeries: p.realizedSeries,
          plannedSeries: p.plannedSeries,
        }))}
        aggregate={portfolioAggregate}
      />

      <div className="space-y-4">
        {projects.length === 0 && (
          <div className="text-center py-10 opacity-60 rounded-box border border-base-content/10">
            No projects yet. Tap <strong>+</strong> to create one.
          </div>
        )}

        {projects.map((proj) => {
          const override = customStateBySlug[proj.slug];
          const seeded = generateDummyTransactions(proj.name);
          const fallback = buildSeriesFromTransactions(
            seeded.startingBalance,
            seeded.transactions
          );

          return (
            <div key={proj.slug} className="relative group">
              <ClickableProjectCard
                slug={proj.slug}
                name={proj.name}
                description={proj.description}
                transactions={override?.transactions ?? seeded.transactions}
                realizedSeries={
                  override?.realizedSeries ?? fallback.realizedSeries
                }
                plannedSeries={
                  override?.plannedSeries ?? fallback.plannedSeries
                }
                terminTargetIdr={
                  override?.terminThreshold ?? DEFAULT_TERMIN_THRESHOLD_IDR
                }
              />

              <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
                <button
                  type="button"
                  className="btn btn-sm btn-circle btn-ghost bg-base-100/90 backdrop-blur border border-base-content/10 shadow-sm pointer-events-auto"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    openEdit(proj);
                  }}
                  aria-label={`Edit ${proj.name}`}
                  title="Edit project"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="w-4 h-4"
                  >
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4z" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-circle btn-ghost bg-base-100/90 backdrop-blur border border-base-content/10 shadow-sm text-error pointer-events-auto"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setPendingDelete(proj);
                  }}
                  aria-label={`Delete ${proj.name}`}
                  title="Delete project"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="w-4 h-4"
                  >
                    <polyline points="3 6 5 6 21 6" />
                    <path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6" />
                    <path d="M10 11v6M14 11v6" />
                    <path d="M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2" />
                  </svg>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {modalNode}

      {pendingDelete && (
        <div className="modal modal-open" role="dialog" aria-modal="true">
          <div className="modal-box max-w-md">
            <h3 className="font-bold text-lg">Delete project?</h3>
            <p className="text-sm opacity-80 mt-2">
              <strong>{pendingDelete.name}</strong> will be removed from the
              overview, and its session data (if any) will be cleared. This
              cannot be undone.
            </p>
            <div className="modal-action">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setPendingDelete(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-error btn-sm"
                onClick={handleDeleteConfirmed}
              >
                Delete
              </button>
            </div>
          </div>
          <button
            type="button"
            className="modal-backdrop"
            aria-label="Close"
            onClick={() => setPendingDelete(null)}
          />
        </div>
      )}

      {/* Floating Action Button */}
      <div className="fixed bottom-6 right-6 z-[100] pointer-events-auto">
        <button
          type="button"
          onClick={openCreate}
          aria-label="Add project"
          title="Add project"
          className="btn btn-primary btn-circle btn-lg shadow-2xl hover:scale-105 active:scale-95 transition-transform"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-6 h-6"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
      </div>
    </main>
  );
}