import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";

/** Renders loading / error states for a query, then `children(data)`. */
export function QueryView<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  if (query.isPending) return <p className="muted">Loading…</p>;
  if (query.isError) return <p className="error">Couldn’t load: {query.error.message}</p>;
  return <>{children(query.data)}</>;
}
