import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { getSharedReportStore } from "@/lib/reports-store";

const patchBodySchema = z.object({
  status: z.string().optional(),
  assigned_to: z.string().nullable().optional(),
  assigned_team: z.string().nullable().optional(),
});

export const Route = createFileRoute("/api/reports/$id")({
  server: {
    handlers: {
      PATCH: async ({ request, params }) => {
        let raw: unknown;
        try {
          raw = await request.json();
        } catch {
          return Response.json({ error: "Invalid JSON request body" }, { status: 400 });
        }
        const parsed = patchBodySchema.safeParse(raw);
        if (!parsed.success) {
          return Response.json({ error: "Invalid update payload" }, { status: 400 });
        }
        try {
          const updated = getSharedReportStore().patch(params.id, parsed.data);
          if (!updated) {
            return Response.json({ error: "Report not found" }, { status: 404 });
          }
          return Response.json(updated, { status: 200 });
        } catch (error) {
          const message = error instanceof Error ? error.message : "Failed to update report";
          return Response.json({ error: message }, { status: 400 });
        }
      },
    },
  },
});
