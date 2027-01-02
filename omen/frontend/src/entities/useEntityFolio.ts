import { useCallback, useEffect, useState } from "react";

export interface UseEntityFolioOptions<
  TSummary extends { slug: string },
  TDetail extends { slug: string },
> {
  campaignSlug: string;
  createdVersion?: number;
  initialSelectedSlug?: string | null;
  listFn: (campaignSlug: string) => Promise<TSummary[]>;
  getFn: (campaignSlug: string, slug: string) => Promise<TDetail>;
  deleteFn: (campaignSlug: string, slug: string) => Promise<void>;
  listErrorMessage: string;
  detailErrorMessage: string;
  deleteErrorMessage: string;
}

export function titledWriteBase(form: {
  title: string;
  status: string;
  visibility: string;
}) {
  return {
    title: form.title.trim(),
    status: form.status.trim() || "active",
    visibility: form.visibility,
  };
}

export function useEntityFolio<
  TSummary extends { slug: string },
  TDetail extends { slug: string },
>({
  campaignSlug,
  createdVersion = 0,
  initialSelectedSlug = null,
  listFn,
  getFn,
  deleteFn,
  listErrorMessage,
  detailErrorMessage,
  deleteErrorMessage,
}: UseEntityFolioOptions<TSummary, TDetail>) {
  const [items, setItems] = useState<TSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(
    initialSelectedSlug ?? null
  );
  const [prevInitialSlug, setPrevInitialSlug] = useState<string | null>(
    initialSelectedSlug ?? null
  );
  const [detail, setDetail] = useState<TDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [showSource, setShowSource] = useState(false);

  // Switch selection if the caller navigates to a new entity slug while mounted.
  if (initialSelectedSlug && initialSelectedSlug !== prevInitialSlug) {
    setPrevInitialSlug(initialSelectedSlug);
    setSelectedSlug(initialSelectedSlug);
  } else if (!initialSelectedSlug && prevInitialSlug !== null) {
    setPrevInitialSlug(null);
  }

  const refreshList = useCallback(async () => {
    const list = await listFn(campaignSlug);
    setItems(list);
    return list;
  }, [campaignSlug, listFn]);

  useEffect(() => {
    let cancelled = false;
    void listFn(campaignSlug)
      .then((list) => {
        if (cancelled) return;
        setItems(list);
        setError(null);
        setSelectedSlug((prev) => {
          if (prev && list.some((item) => item.slug === prev)) return prev;
          if (
            initialSelectedSlug &&
            list.some((item) => item.slug === initialSelectedSlug)
          ) {
            return initialSelectedSlug;
          }
          return list[0]?.slug ?? null;
        });
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : listErrorMessage);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [campaignSlug, createdVersion, initialSelectedSlug, listFn, listErrorMessage]);

  useEffect(() => {
    if (!selectedSlug) return;
    let cancelled = false;
    void getFn(campaignSlug, selectedSlug)
      .then((d) => {
        if (!cancelled) {
          setDetail(d);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : detailErrorMessage);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [campaignSlug, selectedSlug, getFn, detailErrorMessage]);

  const activeDetail =
    selectedSlug && detail?.slug === selectedSlug ? detail : null;
  const detailLoading = Boolean(selectedSlug) && !activeDetail && !error;

  const applyUpdated = useCallback((updated: TDetail & TSummary) => {
    setDetail(updated);
    setItems((prev) =>
      prev.map((item) => (item.slug === updated.slug ? updated : item))
    );
  }, []);

  const saveEntity = useCallback(
    async (
      run: () => Promise<TDetail>,
      fallbackError = "Failed to save.",
      onSaved?: (saved: TDetail) => void
    ): Promise<boolean> => {
      setError(null);
      try {
        const saved = await run();
        await refreshList();
        setSelectedSlug(saved.slug);
        setDetail(saved);
        onSaved?.(saved);
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : fallbackError);
        return false;
      }
    },
    [refreshList]
  );

  const openConfirmDelete = useCallback(() => {
    setDeleteError(null);
    setConfirmDelete(true);
  }, []);

  const handleConfirmDelete = useCallback(async () => {
    if (!detail) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteFn(campaignSlug, detail.slug);
      setConfirmDelete(false);
      const remaining = items.filter((item) => item.slug !== detail.slug);
      setItems(remaining);
      setSelectedSlug(remaining[0]?.slug ?? null);
      if (remaining.length === 0) setDetail(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : deleteErrorMessage);
    } finally {
      setDeleting(false);
    }
  }, [campaignSlug, deleteErrorMessage, deleteFn, detail, items]);

  const deleteDialogProps = useCallback(
    (title: string, entityLabel: string) => ({
      open: confirmDelete,
      title,
      entityLabel,
      deleting,
      error: deleteError,
      onCancel: () => setConfirmDelete(false),
      onConfirm: () => void handleConfirmDelete(),
    }),
    [confirmDelete, deleteError, deleting, handleConfirmDelete]
  );

  return {
    items,
    setItems,
    loading,
    selectedSlug,
    setSelectedSlug,
    detail,
    setDetail,
    applyUpdated,
    saveEntity,
    activeDetail,
    detailLoading,
    error,
    setError,
    refreshList,
    showSource,
    setShowSource,
    confirmDelete,
    setConfirmDelete,
    openConfirmDelete,
    deleteDialogProps,
    deleting,
    deleteError,
    handleConfirmDelete,
  };
}
