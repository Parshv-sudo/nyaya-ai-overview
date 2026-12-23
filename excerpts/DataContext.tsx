import { createContext, useContext, useState, useCallback, ReactNode } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Matter } from '../types';
import { matterApi } from '../services/api';
import { useAuth } from './AuthContext';
import { queryKeys } from '../lib/queryClient';

interface DataContextType {
  matters: Matter[];
  isLoading: boolean;
  isError: boolean;
  error: string | null;
  refreshMatters: () => Promise<void>;
  updateMatter: (updated: Matter) => Promise<void>;
  syncMatterLocal: (updated: Matter) => void;
  createMatter: (matterData: Partial<Matter>) => Promise<Matter | null>;
  deleteMatter: (id: string) => Promise<void>;
  moveToBin: (id: string) => Promise<void>;
  restoreFromBin: (id: string) => Promise<void>;
  emptyBin: () => Promise<void>;
  permanentDelete: (id: string) => Promise<void>;
  unarchiveMatter: (id: string) => Promise<void>;
  archiveMatter: (id: string) => Promise<void>;
}

const DataContext = createContext<DataContextType | undefined>(undefined);

/**
 * Transform API response (snake_case or camelCase) into frontend Matter shape.
 */
export function transformMatterFromApi(raw: any): Matter {
  return {
    id: String(raw.id),
    code: raw.code || '',
    title: raw.title || '',
    client: raw.client || '',
    caseDescription: raw.caseDescription ?? raw.case_description ?? '',
    jurisdiction: raw.jurisdiction || '',
    nextHearing: raw.nextHearing ?? raw.next_hearing ?? '',
    status: raw.status || 'Active',
    isPinned: raw.isPinned ?? raw.is_pinned ?? false,
    isArchived: raw.isArchived ?? raw.is_archived ?? false,
    isDeleted: raw.isDeleted ?? raw.is_deleted ?? false,
    deletedAt: raw.deletedAt ?? raw.deleted_at ?? undefined,
    isCollaborative: raw.isCollaborative ?? raw.is_collaborative ?? false,
    internalNotes: raw.internalNotes ?? raw.internal_notes ?? '',
    missingInfoNote: raw.missingInfoNote ?? raw.missing_info_note ?? '',
    keyIssues: (raw.keyIssues ?? raw.key_issues ?? []).map((ki: any) => ({
      id: String(ki.id),
      title: ki.title || '',
      status: ki.status || 'pending',
      docRef: ki.docRef ?? ki.doc_ref ?? '',
    })),
    timeline: (raw.timeline ?? raw.timeline_events ?? []).map((te: any) => ({
      id: String(te.id),
      date: te.date || '',
      title: te.title || '',
      description: te.description || '',
      statusColor: te.statusColor ?? te.status_color ?? '#0A192F',
    })),
    documentsCount: raw.documentsCount ?? raw.documents_count ?? (raw.documents?.length ?? 0),
    indexedCount: raw.indexedCount ?? raw.indexed_count ?? 0,
    documents: raw.documents ?? [],
    summaryText: raw.summaryText ?? raw.summary_text ?? [],
    summaryConfidence: raw.summaryConfidence ?? raw.summary_confidence ?? '',
    summaryModel: raw.summaryModel ?? raw.summary_model ?? '',
    members: raw.members ?? [],
    opposingCounsels: raw.opposingCounsels ?? raw.opposing_counsels ?? [],
    contradictions: raw.contradictions ?? [],
    missingGaps: raw.missingGaps ?? raw.missing_gaps ?? [],
  };
}

/**
 * Transform frontend Matter -> Django REST API payload.
 */
export function transformMatterToApi(matter: Partial<Matter>): Record<string, any> {
  const payload: Record<string, any> = {};

  if (matter.code !== undefined) payload.code = matter.code;
  if (matter.title !== undefined) payload.title = matter.title;
  if (matter.client !== undefined) payload.client = matter.client;
  if (matter.caseDescription !== undefined) payload.case_description = matter.caseDescription;
  if (matter.jurisdiction !== undefined) payload.jurisdiction = matter.jurisdiction;
  if ((matter as any).nextHearing !== undefined) payload.next_hearing = (matter as any).nextHearing;
  if ((matter as any).next_hearing !== undefined) payload.next_hearing = (matter as any).next_hearing;
  if (matter.status !== undefined) payload.status = matter.status;
  if (matter.isPinned !== undefined) payload.is_pinned = matter.isPinned;
  if (matter.isArchived !== undefined) payload.is_archived = matter.isArchived;
  if (matter.isDeleted !== undefined) payload.is_deleted = matter.isDeleted;
  if (matter.deletedAt !== undefined) payload.deleted_at = matter.deletedAt;
  if (matter.isCollaborative !== undefined) payload.is_collaborative = matter.isCollaborative;
  if (matter.internalNotes !== undefined) payload.internal_notes = matter.internalNotes;
  if (matter.missingInfoNote !== undefined) payload.missing_info_note = matter.missingInfoNote;
  if (matter.summaryText !== undefined) payload.summary_text = matter.summaryText;
  if (matter.summaryConfidence !== undefined) payload.summary_confidence = matter.summaryConfidence;
  if (matter.summaryModel !== undefined) payload.summary_model = matter.summaryModel;
  if (matter.contradictions !== undefined) payload.contradictions = matter.contradictions;
  if (matter.missingGaps !== undefined) payload.missing_gaps = matter.missingGaps;
  if (matter.opposingCounsels !== undefined) payload.opposing_counsels = matter.opposingCounsels;
  if (matter.members !== undefined) payload.members = matter.members;
  if (matter.keyIssues !== undefined) payload.keyIssues = matter.keyIssues;
  if (matter.timeline !== undefined) payload.timeline = matter.timeline;
  if ((matter as any).organization !== undefined) payload.organization = (matter as any).organization;

  return payload;
}

export function DataProvider({ children }: { children: ReactNode }) {
  const { currentUser, globalRole } = useAuth();
  const queryClient = useQueryClient();
  const [mutationError, setMutationError] = useState<string | null>(null);

  const hasToken = Boolean(localStorage.getItem('access_token'));
  const isEnabled = Boolean(currentUser || hasToken);

  // Server state managed by TanStack Query (cached, retried, deduplicated)
  const mattersQuery = useQuery({
    queryKey: queryKeys.matters,
    enabled: isEnabled,
    queryFn: async (): Promise<Matter[]> => {
      const response = await matterApi.getAll();
      const transformed = (response.data as any[]).map(transformMatterFromApi);

      // Auto-purge expired Recycle Bin items for ADMIN users
      const savedRetention = Number(localStorage.getItem('nyaya_bin_retention_days') || '30');
      const retentionDays =
        Number.isInteger(savedRetention) && savedRetention >= 1 && savedRetention <= 365
          ? savedRetention
          : 30;
      const now = Date.now();
      const expired = transformed.filter((m) => {
        if (!m.isDeleted || !m.deletedAt) return false;
        const deletedTime = new Date(m.deletedAt).getTime();
        const ageDays = (now - deletedTime) / (1000 * 60 * 60 * 24);
        return Number.isFinite(deletedTime) && ageDays > retentionDays;
      });

      if (expired.length && globalRole === 'ADMIN') {
        const results = await Promise.allSettled(expired.map((m) => matterApi.delete(Number(m.id))));
        const failedIds = new Set<string>();
        results.forEach((result, index) => {
          if (result.status === 'rejected') {
            failedIds.add(expired[index].id);
          }
        });
        if (failedIds.size) {
          setMutationError(
            `Could not permanently purge ${failedIds.size} expired matter(s). Retry from the Recycle Bin.`
          );
        }
        return transformed.filter(
          (m) => !expired.some((e) => e.id === m.id) || failedIds.has(m.id)
        );
      }

      return transformed;
    },
  });

  const matters = mattersQuery.data ?? [];

  const syncMatterLocal = useCallback(
    (updated: Matter) => {
      queryClient.setQueryData<Matter[]>(queryKeys.matters, (prev = []) =>
        prev.map((m) => (m.id === updated.id ? updated : m))
      );
    },
    [queryClient]
  );

  const refreshMatters = useCallback(async () => {
    setMutationError(null);
    await queryClient.invalidateQueries({ queryKey: queryKeys.matters });
  }, [queryClient]);

  // Optimistic update mutation
  const updateMatterMutation = useMutation({
    mutationFn: async (updated: Matter) => {
      const apiPayload = transformMatterToApi(updated);
      const res = await matterApi.update(Number(updated.id), apiPayload);
      return res.data ? transformMatterFromApi(res.data) : updated;
    },
    onMutate: async (updated) => {
      setMutationError(null);
      await queryClient.cancelQueries({ queryKey: queryKeys.matters });
      const previous = queryClient.getQueryData<Matter[]>(queryKeys.matters);
      queryClient.setQueryData<Matter[]>(queryKeys.matters, (prev = []) =>
        prev.map((m) => (m.id === updated.id ? updated : m))
      );
      return { previous };
    },
    onError: (err: any, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.matters, context.previous);
      }
      setMutationError(err?.response?.data?.detail || 'Failed to update matter.');
    },
    onSuccess: (saved) => {
      queryClient.setQueryData<Matter[]>(queryKeys.matters, (prev = []) =>
        prev.map((m) => (m.id === saved.id ? saved : m))
      );
    },
  });

  const createMatterMutation = useMutation({
    mutationFn: async (matterData: Partial<Matter>) => {
      const apiPayload = transformMatterToApi(matterData);
      const response = await matterApi.create(apiPayload);
      return transformMatterFromApi(response.data);
    },
    onMutate: () => setMutationError(null),
    onSuccess: (newMatter) => {
      queryClient.setQueryData<Matter[]>(queryKeys.matters, (prev = []) => [newMatter, ...prev]);
    },
    onError: (err: any) => {
      const message =
        err?.response?.data?.detail || err?.response?.data?.error || 'Failed to create matter.';
      setMutationError(message);
    },
  });

  const deleteMatterMutation = useMutation({
    mutationFn: async (id: string) => {
      try {
        await matterApi.delete(Number(id));
      } catch (err: any) {
        if (err?.response?.status === 404) return id;
        throw err;
      }
      return id;
    },
    onMutate: async (id) => {
      setMutationError(null);
      await queryClient.cancelQueries({ queryKey: queryKeys.matters });
      const previous = queryClient.getQueryData<Matter[]>(queryKeys.matters);
      queryClient.setQueryData<Matter[]>(queryKeys.matters, (prev = []) =>
        prev.filter((m) => m.id !== id)
      );
      return { previous };
    },
    onError: (err: any, _id, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.matters, context.previous);
      }
      setMutationError(err?.response?.data?.detail || 'Failed to delete matter.');
    },
  });

  const patchFlagsMutation = useMutation({
    mutationFn: async ({
      id,
      payload,
      fallbackPatch,
    }: {
      id: string;
      payload: Record<string, any>;
      fallbackPatch: Partial<Matter>;
    }) => {
      try {
        const res = await matterApi.update(Number(id), payload);
        return { id, updated: res?.data ? transformMatterFromApi(res.data) : undefined, fallbackPatch, removed: false };
      } catch (err: any) {
        if (err?.response?.status === 404) {
          return { id, updated: undefined, fallbackPatch, removed: true };
        }
        throw err;
      }
    },
    onMutate: async ({ id, fallbackPatch }) => {
      setMutationError(null);
      await queryClient.cancelQueries({ queryKey: queryKeys.matters });
      const previous = queryClient.getQueryData<Matter[]>(queryKeys.matters);
      queryClient.setQueryData<Matter[]>(queryKeys.matters, (prev = []) =>
        prev.map((m) => (m.id === id ? { ...m, ...fallbackPatch } : m))
      );
      return { previous };
    },
    onError: (err: any, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.matters, context.previous);
      }
      setMutationError(err?.response?.data?.detail || err?.message || 'Failed to update matter.');
    },
    onSuccess: ({ id, updated, fallbackPatch, removed }) => {
      queryClient.setQueryData<Matter[]>(queryKeys.matters, (prev = []) => {
        if (removed) return prev.filter((m) => m.id !== id);
        return prev.map((m) => (m.id === id ? (updated ?? { ...m, ...fallbackPatch }) : m));
      });
    },
  });

  const updateMatter = async (updated: Matter) => {
    await updateMatterMutation.mutateAsync(updated);
  };

  const createMatter = async (matterData: Partial<Matter>) => {
    return await createMatterMutation.mutateAsync(matterData);
  };

  const deleteMatter = async (id: string) => {
    await deleteMatterMutation.mutateAsync(id);
  };

  const moveToBin = async (id: string) => {
    const deletedAt = new Date().toISOString();
    await patchFlagsMutation.mutateAsync({
      id,
      payload: { is_deleted: true, deleted_at: deletedAt },
      fallbackPatch: { isDeleted: true, deletedAt },
    });
  };

  const restoreFromBin = async (id: string) => {
    await patchFlagsMutation.mutateAsync({
      id,
      payload: { is_deleted: false, deleted_at: null },
      fallbackPatch: { isDeleted: false, deletedAt: undefined },
    });
  };

  const emptyBin = async () => {
    const trashed = matters.filter((m) => m.isDeleted);
    const results = await Promise.allSettled(trashed.map((m) => deleteMatter(m.id)));
    const failed = results.filter((result) => result.status === 'rejected').length;
    if (failed) {
      const message = `Could not permanently delete ${failed} matter(s). The remaining items are still in the Recycle Bin.`;
      setMutationError(message);
      throw new Error(message);
    }
  };

  const permanentDelete = async (id: string) => {
    await deleteMatter(id);
  };

  const unarchiveMatter = async (id: string) => {
    await patchFlagsMutation.mutateAsync({
      id,
      payload: { is_archived: false },
      fallbackPatch: { isArchived: false },
    });
  };

  const archiveMatter = async (id: string) => {
    await patchFlagsMutation.mutateAsync({
      id,
      payload: { is_archived: true },
      fallbackPatch: { isArchived: true },
    });
  };

  const queryError = mattersQuery.error
    ? (mattersQuery.error as any)?.response?.data?.detail || 'Failed to load matters from server.'
    : null;

  return (
    <DataContext.Provider
      value={{
        matters,
        isLoading: isEnabled && mattersQuery.isLoading,
        isError: mattersQuery.isError,
        error: mutationError || queryError,
        refreshMatters,
        updateMatter,
        syncMatterLocal,
        createMatter,
        deleteMatter,
        moveToBin,
        restoreFromBin,
        emptyBin,
        permanentDelete,
        unarchiveMatter,
        archiveMatter,
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export function useData() {
  const context = useContext(DataContext);
  if (context === undefined) {
    throw new Error('useData must be used within a DataProvider');
  }
  return context;
}
