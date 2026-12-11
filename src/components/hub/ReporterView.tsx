import type { Outbox } from "@/hooks/use-outbox";
import { cn } from "@/lib/utils";

import { OutboxQueue } from "./OutboxQueue";
import { ReportForm } from "./ReportForm";

export function ReporterView({
  outbox,
  stacked = false,
}: {
  outbox: Outbox;
  stacked?: boolean;
}) {
  return (
    <div
      className={cn(
        "grid gap-6",
        !stacked && "lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start",
      )}
    >
      <section aria-labelledby="report-heading" className="rounded-lg border bg-card p-4 sm:p-5">
        <h1 id="report-heading" className="font-display text-3xl font-semibold uppercase">
          Report an emergency
        </h1>
        <p className="mt-1 mb-5 text-sm text-muted-foreground">
          Works with weak or no signal. Fill in what you know and submit.
        </p>
        <ReportForm onSubmit={outbox.submit} />
      </section>
      <OutboxQueue outbox={outbox} />
    </div>
  );
}
