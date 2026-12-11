import { createFileRoute } from "@tanstack/react-router";

import { getSharedReportStore } from "@/lib/reports-store";

export const Route = createFileRoute("/api/seed")({
  server: {
    handlers: {
      POST: () => {
        const reports = getSharedReportStore().seed();
        return Response.json({ seeded: reports.length, reports }, { status: 200 });
      },
    },
  },
});
