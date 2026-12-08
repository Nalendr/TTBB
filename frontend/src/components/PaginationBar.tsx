"use client";

import { FormEvent, useEffect, useState } from "react";

const PRESETS = [5, 10, 25, 50, 100];

interface PaginationBarProps {
  page: number;
  totalPages: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}

export function PaginationBar({
  page,
  totalPages,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
}: PaginationBarProps) {
  const isPreset = PRESETS.includes(pageSize);
  const [customOpen, setCustomOpen] = useState(!isPreset);
  const [draft, setDraft] = useState(String(pageSize));

  useEffect(() => {
    setDraft(String(pageSize));
    if (!PRESETS.includes(pageSize)) {
      setCustomOpen(true);
    }
  }, [pageSize]);

  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(total, page * pageSize);

  function handleCustomSubmit(e: FormEvent) {
    e.preventDefault();
    const num = Number(draft);
    if (Number.isFinite(num) && num >= 1) {
      onPageSizeChange(num);
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-4 py-2.5 text-xs text-[var(--text-secondary)]">
      <div className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
        {total === 0 ? (
          "0 results"
        ) : (
          <>
            Showing <strong className="text-[var(--text-primary)]">{start}–{end}</strong> of{" "}
            <strong className="text-[var(--text-primary)]">{total}</strong>
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <div className="flex items-center gap-1.5">
          <label className="text-[11px] text-[var(--text-muted)]">Rows:</label>
          <select
            aria-label="Rows per page"
            value={customOpen ? "custom" : String(pageSize)}
            onChange={(e) => {
              if (e.target.value === "custom") {
                setCustomOpen(true);
                setDraft(String(pageSize));
              } else {
                setCustomOpen(false);
                onPageSizeChange(Number(e.target.value));
              }
            }}
            className="nal-input px-2 py-1 font-mono text-xs"
          >
            {PRESETS.map((n) => (
              <option key={n} value={String(n)}>
                {n}
              </option>
            ))}
            <option value="custom">
              {isPreset ? "Custom..." : `Custom (${pageSize})`}
            </option>
          </select>

          {customOpen && (
            <form onSubmit={handleCustomSubmit} className="flex items-center gap-1">
              <input
                type="number"
                min={1}
                max={500}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                aria-label="Custom rows per page"
                className="nal-input w-16 px-2 py-1 font-mono text-xs"
              />
              <button
                type="submit"
                className="nal-btn-secondary px-2.5 py-1 text-[11px]"
              >
                Apply
              </button>
            </form>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            className="nal-btn-secondary px-2.5 py-1 text-[11px] disabled:opacity-40"
          >
            Prev
          </button>
          <span className="min-w-[68px] text-center font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
            {page} / {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            className="nal-btn-secondary px-2.5 py-1 text-[11px] disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
