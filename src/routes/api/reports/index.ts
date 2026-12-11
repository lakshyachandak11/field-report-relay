import { createFileRoute } from "@tanstack/react-router";

import { getSharedReportStore } from "@/lib/reports-store";

export const Route = createFileRoute("/api/reports/")({
  server: {
    handlers: {
      GET: () => {
        const reports = getSharedReportStore().list();
        return Response.json(reports, { status: 200 });
      },
    },
  },
});
