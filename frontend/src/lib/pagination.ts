"use client";

import { useEffect, useMemo, useState } from "react";

export const PAGE_SIZE_STORAGE_KEY = "nal-table-page-size";
export const DEFAULT_PAGE_SIZE = 10;
const PAGE_SIZE_EVENT = "nal-page-size-change";

export function clampPageSize(value: number): number {
  if (!Number.isFinite(value) || value < 1) return DEFAULT_PAGE_SIZE;
  return Math.min(500, Math.floor(value));
}

export function getStoredPageSize(): number {
  if (typeof window === "undefined") return DEFAULT_PAGE_SIZE;
  try {
    const raw = localStorage.getItem(PAGE_SIZE_STORAGE_KEY);
    if (!raw) return DEFAULT_PAGE_SIZE;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 1
      ? clampPageSize(parsed)
      : DEFAULT_PAGE_SIZE;
  } catch {
    return DEFAULT_PAGE_SIZE;
  }
}

export function setStoredPageSize(size: number): void {
  const next = clampPageSize(size);
  try {
    localStorage.setItem(PAGE_SIZE_STORAGE_KEY, String(next));
  } catch {
    // Ignore storage errors
  }
  window.dispatchEvent(new Event(PAGE_SIZE_EVENT));
}

export function usePagination<T>(items: T[]) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSizeState] = useState<number>(DEFAULT_PAGE_SIZE);

  useEffect(() => {
    const sync = () => setPageSizeState(getStoredPageSize());
    sync();
    window.addEventListener(PAGE_SIZE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(PAGE_SIZE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    if (page !== safePage) setPage(safePage);
  }, [page, safePage]);

  const pagedItems = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return items.slice(start, start + pageSize);
  }, [items, safePage, pageSize]);

  function updatePageSize(nextSize: number) {
    const clamped = clampPageSize(nextSize);
    setPage(1);
    setPageSizeState(clamped);
    setStoredPageSize(clamped);
  }

  return {
    pagedItems,
    page: safePage,
    setPage,
    pageSize,
    setPageSize: updatePageSize,
    total,
    totalPages,
  };
}
