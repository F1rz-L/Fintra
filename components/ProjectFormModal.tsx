"use client";

import React, { useEffect, useState } from "react";

export type ProjectFormValues = {
  name: string;
  description: string;
  seed: boolean;
};

type ProjectFormModalProps = {
  open: boolean;
  mode: "create" | "edit";
  initialValues: ProjectFormValues;
  /** Hide/disable seed toggle (e.g. when editing a project that already has data). */
  seedToggleDisabled?: boolean;
  onCancel: () => void;
  onSubmit: (values: ProjectFormValues) => void;
};

export function ProjectFormModal({
  open,
  mode,
  initialValues,
  seedToggleDisabled = false,
  onCancel,
  onSubmit,
}: ProjectFormModalProps) {
  const [name, setName] = useState(initialValues.name);
  const [description, setDescription] = useState(initialValues.description);
  const [seed, setSeed] = useState(initialValues.seed);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(initialValues.name);
    setDescription(initialValues.description);
    setSeed(initialValues.seed);
    setTouched(false);
  }, [open, initialValues]);

  if (!open) return null;

  const nameError = !name.trim() ? "Project name is required." : null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (nameError) return;
    onSubmit({
      name: name.trim(),
      description: description.trim(),
      seed,
    });
  };

  return (
    <div className="modal modal-open" role="dialog" aria-modal="true">
      <div className="modal-box max-w-lg">
        <h3 className="font-bold text-lg">
          {mode === "create" ? "Add Project" : "Edit Project"}
        </h3>

        <form onSubmit={handleSubmit} className="space-y-3 mt-3">
          <label className="form-control w-full">
            <span className="label-text text-xs mb-1">Project name</span>
            <input
              type="text"
              className={`input input-bordered input-sm w-full ${
                touched && nameError ? "input-error" : ""
              }`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Kunjungan KDM ke ITS"
              autoFocus
            />
            {touched && nameError && (
              <span className="text-[11px] text-error mt-1">{nameError}</span>
            )}
          </label>

          <label className="form-control w-full">
            <span className="label-text text-xs mb-1">Description (optional)</span>
            <textarea
              className="textarea textarea-bordered textarea-sm w-full"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short note about this project"
            />
          </label>

          {mode === "create" && (
            <label className="label cursor-pointer justify-start gap-2 pt-1">
              <input
                type="checkbox"
                className="checkbox checkbox-sm checkbox-primary"
                checked={seed}
                onChange={(e) => setSeed(e.target.checked)}
              />
              <span className="label-text text-xs">
                Seed project with dummy data
              </span>
            </label>
          )}

          {mode === "edit" && seedToggleDisabled && (
            <p className="text-[11px] opacity-60">
              This project already has transaction data, so seeding is disabled.
            </p>
          )}

          {mode === "edit" && !seedToggleDisabled && (
            <label className="label cursor-pointer justify-start gap-2 pt-1">
              <input
                type="checkbox"
                className="checkbox checkbox-sm checkbox-primary"
                checked={seed}
                onChange={(e) => setSeed(e.target.checked)}
              />
              <span className="label-text text-xs">
                Seed project with dummy data (project is currently empty)
              </span>
            </label>
          )}

          <div className="modal-action">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={onCancel}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              {mode === "create" ? "Create Project" : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
      <button
        type="button"
        className="modal-backdrop"
        aria-label="Close"
        onClick={onCancel}
      />
    </div>
  );
}