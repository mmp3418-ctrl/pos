"use client";

import { FormEvent, useState } from "react";

import { Dialog } from "@/components/ui/Dialog";
import {
  createCategory,
  deleteCategory,
  renameCategory,
} from "@/lib/data/inventory";
import type { CatalogCategory } from "@/lib/products/types";
import { createClient } from "@/lib/supabase/client";

type CategoriesModalProps = {
  open: boolean;
  categories: CatalogCategory[];
  onClose: () => void;
  onChanged: () => void;
};

export function CategoriesModal({
  open,
  categories,
  onClose,
  onChanged,
}: CategoriesModalProps) {
  const [name, setName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  function validateName(value: string): string | null {
    const trimmed = value.trim();
    if (!trimmed) {
      return "أدخل اسم التصنيف.";
    }

    const duplicate = categories.some(
      (category) =>
        category.name.trim() === trimmed && category.id !== editingId,
    );
    if (duplicate) {
      return "اسم التصنيف مستخدم بالفعل.";
    }

    return null;
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }

    const validationError = validateName(name);
    if (validationError) {
      setError(validationError);
      return;
    }

    setPending(true);
    setError(null);
    const { error: insertError } = await createCategory(createClient(), name.trim());
    setPending(false);

    if (insertError) {
      setError(insertError);
      return;
    }

    setName("");
    onChanged();
  }

  async function handleRename(categoryId: string) {
    if (pending) {
      return;
    }

    const validationError = validateName(editingName);
    if (validationError) {
      setError(validationError);
      return;
    }

    setPending(true);
    setError(null);
    const { error: updateError } = await renameCategory(
      createClient(),
      categoryId,
      editingName.trim(),
    );
    setPending(false);

    if (updateError) {
      setError(updateError);
      return;
    }

    setEditingId(null);
    onChanged();
  }

  async function handleDelete(categoryId: string) {
    if (pending) {
      return;
    }

    setPending(true);
    setError(null);
    const { error: deleteError } = await deleteCategory(createClient(), categoryId);
    setPending(false);

    if (deleteError) {
      setError(deleteError);
      return;
    }

    setConfirmDeleteId(null);
    onChanged();
  }

  return (
    <Dialog title="إدارة التصنيفات" open={open} onClose={onClose}>
      <form className="space-y-3" onSubmit={handleCreate} noValidate>
        <label htmlFor="category-name" className="block text-sm font-medium">
          تصنيف جديد
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="category-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="app-field flex-1"
          />
          <button
            type="submit"
            disabled={pending}
            className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60"
          >
            إضافة
          </button>
        </div>
      </form>

      {error ? (
        <p role="alert" className="mt-3 text-sm text-foreground font-medium">
          {error}
        </p>
      ) : null}

      {categories.length === 0 ? (
        <p className="mt-4 rounded-md border border-dashed border-border px-3 py-6 text-center text-sm text-muted">
          لا توجد تصنيفات بعد.
        </p>
      ) : (
        <ul className="mt-4 space-y-2">
          {categories.map((category) => (
            <li
              key={category.id}
              className="rounded-md border border-border bg-surface-raised p-3"
            >
              {editingId === category.id ? (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    value={editingName}
                    onChange={(event) => setEditingName(event.target.value)}
                    className="app-field flex-1"
                  />
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => void handleRename(category.id)}
                    className="min-h-11 rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:opacity-60"
                  >
                    حفظ
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="min-h-11 rounded-md border border-border px-3 text-sm"
                  >
                    إلغاء
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">
                    {category.name}
                    {category.is_active ? null : (
                      <span className="ms-2 text-sm text-muted">غير نشط</span>
                    )}
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(category.id);
                        setEditingName(category.name);
                        setError(null);
                      }}
                      className="min-h-11 rounded-md border border-border px-3 text-sm"
                    >
                      إعادة تسمية
                    </button>
                    {confirmDeleteId === category.id ? (
                      <>
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => void handleDelete(category.id)}
                          className="min-h-11 rounded-md bg-danger px-3 text-sm font-semibold text-background disabled:opacity-60"
                        >
                          تأكيد الحذف
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-11 rounded-md border border-border px-3 text-sm"
                        >
                          تراجع
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(category.id)}
                        className="min-h-11 rounded-md border border-border px-3 text-sm text-foreground font-medium"
                      >
                        حذف
                      </button>
                    )}
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
