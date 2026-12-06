import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import { describe } from "./describe";

/**
 * Change history with Revert buttons. `filter` is passed to GET /mod/audit,
 * e.g. { star: "12" }, { player: "5" }, { entityType: "hack" }, or {} for everything.
 */
export function HistoryList({ filter, showEntity = false }: { filter: Record<string, string>; showEntity?: boolean }) {
  const queryClient = useQueryClient();
  const query = useInfiniteQuery({
    queryKey: ["audit", filter],
    queryFn: ({ pageParam }) => api.mod.audit(pageParam ? { ...filter, cursor: String(pageParam) } : filter),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const revert = useMutation({
    mutationFn: api.mod.revert,
    // A revert can touch anything (list order, clears, players), so refresh everything.
    onSuccess: () => queryClient.invalidateQueries(),
  });

  if (query.isPending) return <p className="muted">Loading history…</p>;
  if (query.isError) return <p className="error">{query.error.message}</p>;
  const entries = query.data.pages.flatMap((p) => p.entries);
  if (!entries.length) return <p className="muted">No changes yet.</p>;

  return (
    <>
      {revert.isError && <p className="error">{revert.error.message}</p>}
      <ul className="plain history">
        {entries.map((e) => (
          <li key={e.id} className={e.revertedAt ? "reverted" : undefined}>
            <div className="row spread">
              <span>
                {showEntity && e.entityLabel && <strong>{e.entityLabel}: </strong>}
                {describe(e)}
              </span>
              {e.revertable && (
                <button
                  className="secondary small"
                  disabled={revert.isPending}
                  onClick={() => confirm("Revert this change?") && revert.mutate(e.id)}
                >
                  Revert
                </button>
              )}
            </div>
            <div className="muted small-inline">
              {e.actor?.displayName ?? "system"} · {e.createdAt.replace("T", " ").slice(0, 16)}
              {e.revertedAt && ` · reverted by ${e.revertedBy?.displayName ?? "?"}`}
            </div>
          </li>
        ))}
      </ul>
      {query.hasNextPage && (
        <button className="secondary" onClick={() => query.fetchNextPage()} disabled={query.isFetchingNextPage}>
          Older changes
        </button>
      )}
    </>
  );
}
