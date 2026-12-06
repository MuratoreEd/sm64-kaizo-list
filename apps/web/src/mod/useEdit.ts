import { useMutation, useQueryClient } from "@tanstack/react-query";

/**
 * A mod edit: runs `fn`, then refreshes every cached query. Edits can shift list
 * positions, clear counts, player pages and history all at once, so refreshing
 * everything is simpler and safer than tracking which keys each edit touches.
 */
export function useEdit<A, R>(fn: (arg: A) => Promise<R>, onDone?: (result: R, arg: A) => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async (result, arg) => {
      await queryClient.invalidateQueries();
      onDone?.(result, arg);
    },
  });
}
