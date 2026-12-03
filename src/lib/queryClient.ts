import { QueryClient } from "@tanstack/react-query";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Avoid re-fetching list data (and the photo URLs embedded in it) on every
      // navigation/remount/window-focus, so <img> src strings stay stable and the
      // browser can actually reuse its cached images instead of re-downloading them.
      staleTime: 5 * 60 * 1000,
      gcTime: 15 * 60 * 1000,
      refetchOnWindowFocus: false,
    },
  },
});

// The cache is shared by the whole page session, so it must be emptied whenever the signed-in user
// changes (logout / login) — otherwise the next user briefly sees the previous user's data.
export const clearUserCache = () => {
  queryClient.cancelQueries();
  queryClient.clear();
};
