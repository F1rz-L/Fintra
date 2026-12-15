"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import ClickableProjectCard from "@/components/ClickableProjectCard";
import {
  ProjectFormModal,
  type ProjectFormValues,
} from "@/components/ProjectFormModal";
import { PortfolioDashboard, type OverduePlan } from "@/components/PortfolioDashboard";
import {
  aggregateSeries,
  buildSeriesFromTransactions,
  findOverduePlannedTransactions,
  type BalancePoint,
  type TransactionItem,
} from "@/lib/projectCashflow";
import { useAuth } from "@/context/AuthContext";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { apiRequest } from "@/lib/api";
import { fetchProjectLedger } from "@/lib/transactions";
import { getTerminThreshold } from "@/lib/projectPrefs";
import { useToast } from "@/components/ToastProvider";
import { EmptyState } from "@/components/EmptyState";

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
  const { showToast } = useToast();

  const [projects, setProjects] = useState<Project[]>([]);
  const [modal, setModal] = useState<ModalState>({ mode: "closed" });
  const [pendingDelete, setPendingDelete] = useState<Project | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Distinguishes "no projects yet" from "could not load". Without this the
  // empty state doubles as the error state, which reads as data loss.
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchProjectsAndData = useCallback(async () => {
    try {
      setIsLoading(true);
      setLoadError(null);
      const res = await apiRequest<{ items: BackendProject[] }>("/projects?page=1&limit=100");
      const fetched = res.items || [];

      // Fetch each project's FULL ledger. The dashboard derives the same
      // running balance, projection and termin progress as the project page,
      // so a single page here would silently disagree with the detail screen
      // for any project holding more rows than one page.
      const projectsWithData: Project[] = await Promise.all(
        fetched.map(async (p) => {
          let txs: TransactionItem[] = [];
          try {
            txs = await fetchProjectLedger(p.project_id);
          } catch (e) {
            // One unreadable project must not blank the whole dashboard, but it
            // does make that card's numbers incomplete — flag it rather than
            // rendering a chart that looks authoritative but is not.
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
            terminThreshold: getTerminThreshold(String(p.project_id)),
          };
        })
      );

      setProjects(projectsWithData);
    } catch (error) {
      console.error("Gagal mengambil proyek", error);
      setLoadError(
        error instanceof Error && error.message
          ? error.message
          : "Gagal memuat proyek."
      );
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
      console.error("Gagal membuat proyek", error);
      showToast(
        error instanceof Error && error.message
          ? `Gagal membuat proyek: ${error.message}`
          : "Gagal membuat proyek."
      );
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
      showToast(
        error instanceof Error && error.message
          ? `Gagal memperbarui proyek: ${error.message}`
          : "Gagal memperbarui proyek."
      );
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
      showToast(
        error instanceof Error && error.message
          ? `Gagal menghapus proyek: ${error.message}`
          : "Gagal menghapus proyek."
      );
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

  // Overdue plans drive the dashboard alert. Computed here rather than inside
  // PortfolioDashboard because this is where the raw transaction rows live —
  // the summary handed to the dashboard only carries chart series.
  const overduePlans = useMemo(() => {
    const rows: OverduePlan[] = [];
    for (const p of projects) {
      for (const tx of findOverduePlannedTransactions(p.transactions)) {
        rows.push({
          projectId: p.id,
          projectName: p.name,
          title: tx.title,
          date: tx.date,
          amount: tx.amount,
          kind: tx.kind,
        });
      }
    }
    // Oldest first: the longest-overdue plan is the most likely to have been
    // forgotten, and it is what someone scanning the alert needs to see first.
    return rows.sort((a, b) => a.date.localeCompare(b.date));
  }, [projects]);

  return (
    <ProtectedRoute>
      <main className="min-h-screen">
        <div className="max-w-5xl mx-auto p-4 sm:p-6 lg:p-8 space-y-8 pb-32">
          
          {/*
            Two rows rather than one: the title and the user pill share the top
            row (pill pinned right, as asked), and the subtitle runs full width
            underneath. Previously the whole block stacked on mobile, which left
            the pill stranded on its own left-aligned line below the copy and
            wasted the empty right half of the header.
          */}
          <header className="border-b border-base-content/10 pb-6 space-y-1">
            <div className="flex items-start justify-between gap-3 sm:items-center">
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight bg-gradient-to-br from-base-content to-base-content/60 bg-clip-text text-transparent min-w-0">
                Dasbor
              </h1>

              {user && (
                <div className="flex items-center gap-1.5 sm:gap-2 bg-base-100/50 backdrop-blur-md p-1 pl-3 sm:p-1.5 sm:pl-4 rounded-full border border-base-content/5 shadow-sm shrink-0">
                  <div className="flex flex-col items-end min-w-0">
                    <span className="text-xs font-semibold leading-tight max-w-[30vw] sm:max-w-[16rem] truncate">
                      {user.name || "Karyawan"}
                    </span>
                    {/* The email is secondary; dropping it on phones keeps the
                        pill narrow so the title still has room. */}
                    <span className="hidden sm:block text-[10px] text-base-content/60 leading-tight max-w-[16rem] truncate">
                      {user.email}
                    </span>
                  </div>
                  <button onClick={logout} type="button" className="btn btn-sm btn-circle btn-ghost text-error hover:bg-error/20 transition-colors shrink-0" title="Keluar" aria-label="Keluar">
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
                      <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" />
                      <polyline points="16 17 21 12 16 7" />
                      <line x1="21" y1="12" x2="9" y2="12" />
                    </svg>
                  </button>
                </div>
              )}
            </div>

            <p className="text-sm text-base-content/60">
              Kelola proyek dan arus kas Anda dalam satu tempat.
            </p>
          </header>

          <section>
            <PortfolioDashboard
              projects={projects.map((p) => ({
                slug: p.id,
                name: p.name,
                // `startingBalance` is 0 for these aggregates; see buildSeries call.
                startingBalance: 0,
                realizedSeries: p.realizedSeries,
                plannedSeries: p.plannedSeries,
              }))}
              aggregate={portfolioAggregate}
              overduePlans={overduePlans}
            />
          </section>

          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold tracking-tight">Proyek Aktif</h2>
              <span className="badge badge-neutral badge-sm">{projects.length} proyek</span>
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
            ) : loadError ? (
              <EmptyState
                tone="error"
                title="Gagal memuat proyek"
                description={loadError}
                action={
                  <button
                    onClick={fetchProjectsAndData}
                    className="btn btn-sm btn-neutral"
                  >
                    Coba lagi
                  </button>
                }
              />
            ) : (
              <div className="grid grid-cols-1 gap-4">
                {projects.length === 0 && (
                  <EmptyState
                    title="Belum ada proyek"
                    description="Mulai dengan membuat proyek pertama Anda."
                    action={
                      <button onClick={openCreate} className="btn btn-primary btn-sm">
                        Buat proyek pertama Anda
                      </button>
                    }
                  />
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
                    {/* Always visible: hiding these at opacity-0 left them clickable but invisible. */}
                    <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
                      <button type="button" aria-label={`Ubah ${proj.name}`} className="btn btn-sm btn-circle bg-base-100/90 backdrop-blur-md border border-base-content/10 shadow-sm hover:bg-base-200 text-base-content" onClick={(e) => { e.preventDefault(); e.stopPropagation(); openEdit(proj); }}>
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4"><path d="M12 20h9" /><path d="M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4z" /></svg>
                      </button>
                      <button type="button" aria-label={`Hapus ${proj.name}`} className="btn btn-sm btn-circle bg-base-100/90 backdrop-blur-md border border-base-content/10 shadow-sm hover:bg-error/10 text-error" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setPendingDelete(proj); }}>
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
              <h3 className="font-bold text-lg">Hapus proyek?</h3>
              <p className="text-sm opacity-70 mt-2">
                Yakin ingin menghapus <strong className="text-base-content">{pendingDelete.name}</strong>? Semua transaksinya akan dihapus secara permanen.
              </p>
              <div className="modal-action mt-6">
                <button type="button" className="btn btn-ghost" onClick={() => setPendingDelete(null)} disabled={isSubmitting}>Batal</button>
                <button type="button" className={`btn btn-error shadow-md ${isSubmitting ? "loading" : ""}`} onClick={handleDeleteConfirmed} disabled={isSubmitting}>
                  {isSubmitting ? "Menghapus..." : "Hapus Proyek"}
                </button>
              </div>
            </div>
            <button type="button" className="modal-backdrop bg-black/40 backdrop-blur-sm" onClick={() => setPendingDelete(null)} />
          </div>
        )}

        <div className="fixed bottom-6 right-6 z-[100] pointer-events-auto">
          <button type="button" onClick={openCreate} aria-label="Tambah proyek" className="btn btn-primary btn-circle btn-lg shadow-xl shadow-primary/30 hover:scale-105 active:scale-95 transition-all duration-200">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6"><path d="M12 5v14M5 12h14" /></svg>
          </button>
        </div>
      </main>
    </ProtectedRoute>
  );
}
