"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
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
  type BalancePoint,
  type TransactionItem,
} from "@/lib/projectCashflow";
import { useAuth } from "@/context/AuthContext";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { apiRequest } from "@/lib/api";

interface BackendProject {
  project_id: number;
  name: string;
  description: string | null;
  status: string | null;
  created_at: string;
}

export interface Project {
  id: string;
  name: string;
  description?: string;
  status?: string;
  createdAt?: string;
  // We'll attach these once we fetch transactions for the dashboard
  transactions: TransactionItem[];
  realizedSeries: BalancePoint[];
  plannedSeries: BalancePoint[];
  terminThreshold: number;
}

type ModalState =
  | { mode: "closed" }
  | { mode: "create"; values: ProjectFormValues }
  | { mode: "edit"; project: Project; values: ProjectFormValues };

export default function ProjectsHomePage() {
  const { user, logout } = useAuth();

  const [projects, setProjects] = useState<Project[]>([]);
  const [modal, setModal] = useState<ModalState>({ mode: "closed" });
  const [pendingDelete, setPendingDelete] = useState<Project | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchProjectsAndData = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await apiRequest<{ items: BackendProject[] }>("/projects?page=1&limit=100");
      const fetched = res.items || [];

      // For each project, fetch its transactions to build the chart data
      const projectsWithData: Project[] = await Promise.all(
        fetched.map(async (p) => {
          let txs: TransactionItem[] = [];
          try {
            // Fetch transactions for this project
            const txRes = await apiRequest<{ items: any[] }>(`/projects/${p.project_id}/transactions?page=1&limit=100`);
            txs = (txRes.items || []).map((t) => ({
              id: t.transaction_id,
              date: t.transaction_date,
              title: t.description || "No description",
              amount: t.amount,
              kind: t.direction === "in" ? "inflow" : "outflow",
              status: t.stage === "realized" ? "realized" : "planned",
              isTermin: !!t.termin_id,
              attachment: t.has_file ? { name: "Attachment", size: 0, type: "", url: "" } : undefined
            }));
          } catch (e) {
            console.warn(`Could not load transactions for ${p.name}`, e);
          }

          const { realizedSeries, plannedSeries } = buildSeriesFromTransactions(0, txs);

          return {
            id: String(p.project_id),
            name: p.name,
            description: p.description ?? undefined,
            status: p.status ?? undefined,
            createdAt: p.created_at,
            transactions: txs,
            realizedSeries,
            plannedSeries,
            terminThreshold: DEFAULT_TERMIN_THRESHOLD_IDR,
          };
        })
      );

      setProjects(projectsWithData);
    } catch (error) {
      console.error("Failed to fetch projects", error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProjectsAndData();
  }, [fetchProjectsAndData]);

  const openCreate = () => {
    setModal({ mode: "create", values: { name: "", description: "" } });
  };

  const openEdit = (project: Project) => {
    setModal({
      mode: "edit",
      project,
      values: { name: project.name, description: project.description ?? "" },
    });
  };

  const handleCreate = async (values: ProjectFormValues) => {
    setIsSubmitting(true);
    try {
      await apiRequest<BackendProject>("/projects", {
        method: "POST",
        body: JSON.stringify({ name: values.name, description: values.description || null }),
      });
      await fetchProjectsAndData();
      setModal({ mode: "closed" });
    } catch (error) {
      alert("Failed to create project. Check console.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEdit = async (project: Project, values: ProjectFormValues) => {
    setIsSubmitting(true);
    try {
      await apiRequest(`/projects/${project.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: values.name, description: values.description || null }),
      });
      await fetchProjectsAndData();
      setModal({ mode: "closed" });
    } catch (error) {
      alert("Failed to update project.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteConfirmed = async () => {
    if (!pendingDelete) return;
    setIsSubmitting(true);
    try {
      await apiRequest(`/projects/${pendingDelete.id}`, { method: "DELETE" });
      await fetchProjectsAndData();
      setPendingDelete(null);
    } catch (error) {
      alert("Failed to delete project.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const modalNode = useMemo(() => {
    if (modal.mode === "closed") return null;
    return (
      <ProjectFormModal
        open
        mode={modal.mode}
        initialValues={modal.values}
        onCancel={() => setModal({ mode: "closed" })}
        onSubmit={(values) => {
          if (modal.mode === "create") handleCreate(values);
          else if (modal.mode === "edit") handleEdit(modal.project, values);
        }}
      />
    );
  }, [modal]);

  const portfolioAggregate = useMemo(
    () =>
      aggregateSeries(
        projects.map((p) => ({
          realizedSeries: p.realizedSeries,
          plannedSeries: p.plannedSeries,
        }))
      ),
    [projects]
  );

  return (
    <ProtectedRoute>
      <main className="min-h-screen">
        <div className="max-w-5xl mx-auto p-4 sm:p-6 lg:p-8 space-y-8 pb-32">
          
          <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-base-content/10 pb-6">
            <div className="space-y-1">
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight bg-gradient-to-br from-base-content to-base-content/60 bg-clip-text text-transparent">
                Dashboard
              </h1>
              <p className="text-sm text-base-content/60">
                Manage your projects and cashflow in one place.
              </p>
            </div>

            {user && (
              <div className="flex items-center gap-2 bg-base-100/50 backdrop-blur-md p-1.5 pl-4 rounded-full border border-base-content/5 shadow-sm self-start sm:self-auto">
                <div className="flex flex-col items-end mr-2">
                  <span className="text-xs font-semibold leading-tight">{user.name || "Employee"}</span>
                  <span className="text-[10px] text-base-content/60 leading-tight">{user.email}</span>
                </div>
                <button onClick={logout} type="button" className="btn btn-sm btn-circle btn-ghost text-error hover:bg-error/20 transition-colors" title="Log out">
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
                    <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" />
                    <polyline points="16 17 21 12 16 7" />
                    <line x1="21" y1="12" x2="9" y2="12" />
                  </svg>
                </button>
              </div>
            )}
          </header>

          <section>
            <PortfolioDashboard
              projects={projects.map((p) => ({
                slug: p.id,
                name: p.name,
                realizedSeries: p.realizedSeries,
                plannedSeries: p.plannedSeries,
              }))}
              aggregate={portfolioAggregate}
            />
          </section>

          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold tracking-tight">Active Projects</h2>
              <span className="badge badge-neutral badge-sm">{projects.length} total</span>
            </div>

            {isLoading ? (
              // 3 Skeleton cards while fetching
              <div className="grid grid-cols-1 gap-4">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="card w-full flex flex-col md:flex-row animate-pulse h-48 bg-base-200/50">
                    <div className="flex-2 p-4 space-y-3">
                      <div className="h-6 bg-base-300 rounded w-1/2"></div>
                      <div className="h-4 bg-base-300 rounded w-1/3"></div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4">
                {projects.length === 0 && (
                  <div className="flex flex-col items-center justify-center py-20 px-4 text-center rounded-3xl border border-dashed border-base-content/20 bg-base-200/30 backdrop-blur-sm">
                    <h3 className="text-lg font-semibold mb-1">No projects yet</h3>
                    <p className="text-sm text-base-content/60 max-w-sm mb-6">
                      Get started by creating your first project.
                    </p>
                    <button onClick={openCreate} className="btn btn-primary btn-sm">
                      Create your first project
                    </button>
                  </div>
                )}

                {projects.map((proj) => (
                  <div key={proj.id} className="relative group transition-all duration-300 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-primary/5 rounded-box">
                    <ClickableProjectCard
                      slug={proj.id}
                      name={proj.name}
                      description={proj.description}
                      transactions={proj.transactions}
                      realizedSeries={proj.realizedSeries}
                      plannedSeries={proj.plannedSeries}
                      terminTargetIdr={proj.terminThreshold}
                    />
                    <div className="absolute top-4 right-4 z-20 flex items-center gap-2 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-all duration-200">
                      <button type="button" className="btn btn-sm btn-circle bg-base-100/80 backdrop-blur-md border border-base-content/10 shadow-sm hover:bg-base-100 text-base-content pointer-events-auto" onClick={(e) => { e.preventDefault(); e.stopPropagation(); openEdit(proj); }}>
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4"><path d="M12 20h9" /><path d="M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4z" /></svg>
                      </button>
                      <button type="button" className="btn btn-sm btn-circle bg-base-100/80 backdrop-blur-md border border-base-content/10 shadow-sm hover:bg-error/10 text-error pointer-events-auto" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setPendingDelete(proj); }}>
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6" /><path d="M10 11v6M14 11v6" /><path d="M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2" /></svg>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {modalNode}

        {pendingDelete && (
          <div className="modal modal-open" role="dialog" aria-modal="true">
            <div className="modal-box max-w-md border border-base-content/10 shadow-2xl rounded-3xl">
              <h3 className="font-bold text-lg">Delete project?</h3>
              <p className="text-sm opacity-70 mt-2">
                Are you sure you want to delete <strong className="text-base-content">{pendingDelete.name}</strong>? This will permanently delete all its transactions.
              </p>
              <div className="modal-action mt-6">
                <button type="button" className="btn btn-ghost" onClick={() => setPendingDelete(null)} disabled={isSubmitting}>Cancel</button>
                <button type="button" className={`btn btn-error shadow-md ${isSubmitting ? "loading" : ""}`} onClick={handleDeleteConfirmed} disabled={isSubmitting}>
                  {isSubmitting ? "Deleting..." : "Delete Project"}
                </button>
              </div>
            </div>
            <button type="button" className="modal-backdrop bg-black/40 backdrop-blur-sm" onClick={() => setPendingDelete(null)} />
          </div>
        )}

        <div className="fixed bottom-6 right-6 z-[100] pointer-events-auto">
          <button type="button" onClick={openCreate} aria-label="Add project" className="btn btn-primary btn-circle btn-lg shadow-xl shadow-primary/30 hover:scale-105 active:scale-95 transition-all duration-200">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6"><path d="M12 5v14M5 12h14" /></svg>
          </button>
        </div>
      </main>
    </ProtectedRoute>
  );
}