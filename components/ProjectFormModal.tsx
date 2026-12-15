"use client";

import React, { useEffect, useState } from "react";

export type ProjectFormValues = {
  name: string;
  description: string;
};

type ProjectFormModalProps = {
  open: boolean;
  mode: "create" | "edit";
  initialValues: ProjectFormValues;
  onCancel: () => void;
  onSubmit: (values: ProjectFormValues) => void;
};

export function ProjectFormModal({
  open,
  mode,
  initialValues,
  onCancel,
  onSubmit,
}: ProjectFormModalProps) {
  const [name, setName] = useState(initialValues.name);
  const [description, setDescription] = useState(initialValues.description);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(initialValues.name);
    setDescription(initialValues.description);
    setTouched(false);
  }, [open, initialValues]);

  if (!open) return null;

  const nameError = !name.trim() ? "Nama proyek wajib diisi." : null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (nameError) return;
    onSubmit({
      name: name.trim(),
      description: description.trim(),
    });
  };

  return (
    <div className="modal modal-open" role="dialog" aria-modal="true">
      <div className="modal-box max-w-lg">
        <h3 className="font-bold text-lg">
          {mode === "create" ? "Tambah Proyek" : "Ubah Proyek"}
        </h3>

        <form onSubmit={handleSubmit} className="space-y-3 mt-3">
          <label className="flex flex-col w-full">
            <span className="text-xs font-medium opacity-70 mb-1">Nama proyek</span>
            <input
              type="text"
              className={`input input-sm w-full ${
                touched && nameError ? "input-error" : ""
              }`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="mis. Kunjungan KDM ke ITS"
              autoFocus
            />
            {touched && nameError && (
              <span className="text-[11px] text-error mt-1">{nameError}</span>
            )}
          </label>

          <label className="flex flex-col w-full">
            <span className="text-xs font-medium opacity-70 mb-1">Deskripsi (opsional)</span>
            <textarea
              className="textarea textarea-sm w-full"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Catatan singkat tentang proyek ini"
            />
          </label>

          <div className="modal-action">
            <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
              Batal
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              {mode === "create" ? "Buat Proyek" : "Simpan Perubahan"}
            </button>
          </div>
        </form>
      </div>
      <button type="button" className="modal-backdrop" aria-label="Tutup" onClick={onCancel} />
    </div>
  );
}
