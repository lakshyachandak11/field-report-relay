import { createFileRoute } from "@tanstack/react-router";

import { getSharedReportStore } from "@/lib/reports-store";

export const Route = createFileRoute("/api/reports/sync")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return Response.json({ error: "Invalid JSON request body" }, { status: 400 });
        }
        try {
          const result = getSharedReportStore().sync(body);
          return Response.json(result, { status: 200 });
        } catch (error) {
          const message = error instanceof Error ? error.message : "Failed to sync reports";
          return Response.json({ error: message }, { status: 400 });
        }
      },
    },
  },
});
