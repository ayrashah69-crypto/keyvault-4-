import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { getRouter } from "@/router";
import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it("matches a page for / instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });

  it("retries transient fetch errors in ensureQueryData without retrying auth/business errors", async () => {
    const router = getRouter();
    const { queryClient } = router.options.context;

    expect(queryClient.getDefaultOptions().queries?.staleTime).toBe(30_000);
    expect(queryClient.getDefaultOptions().queries?.refetchOnWindowFocus).toBe(false);

    let transientAttempts = 0;
    const recovered = await queryClient.ensureQueryData({
      queryKey: ["test-transient"],
      queryFn: async () => {
        transientAttempts += 1;
        if (transientAttempts < 2) throw new TypeError("Failed to fetch");
        return { ok: true };
      },
      retryDelay: 0,
    });
    expect(recovered).toEqual({ ok: true });
    expect(transientAttempts).toBe(2);

    let authAttempts = 0;
    await expect(
      queryClient.ensureQueryData({
        queryKey: ["test-non-transient"],
        queryFn: async () => {
          authAttempts += 1;
          throw new Error("Unauthorized");
        },
        retryDelay: 0,
      }),
    ).rejects.toThrow("Unauthorized");
    expect(authAttempts).toBe(1);
  });
});
