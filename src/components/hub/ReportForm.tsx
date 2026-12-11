import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { findLocationByPincode } from "@/lib/bengaluru-locations";
import {
  DISASTER_TYPES,
  INCIDENT_TYPES,
  URGENCY_LEVELS,
  reportInputSchema,
  type ReportInput,
} from "@/lib/reports";
import { cn } from "@/lib/utils";

import { BengaluruLocationCombobox } from "./BengaluruLocationCombobox";

type FieldName = keyof ReportInput;
type Errors = Partial<Record<FieldName, string>>;

function isFieldName(value: unknown): value is FieldName {
  return typeof value === "string" && value in reportInputSchema.shape;
}

function FieldError({ id, message }: { id: string; message: string | undefined }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-1 text-sm font-medium text-critical">
      {message}
    </p>
  );
}

export function ReportForm({ onSubmit }: { onSubmit: (input: ReportInput) => void }) {
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [disasterType, setDisasterType] = useState("");
  const [incidentType, setIncidentType] = useState("");
  const [urgency, setUrgency] = useState<number | null>(null);
  const [people, setPeople] = useState("");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Errors>({});

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const matchedByPin = findLocationByPincode(location.trim());
    const normalizedLocation = matchedByPin ? matchedByPin.label : location;

    const result = reportInputSchema.safeParse({
      reporter_name: name,
      location: normalizedLocation,
      disasterType,
      incident_type: incidentType,
      urgency: urgency ?? undefined,
      people_affected: people.trim() === "" ? undefined : Number(people),
      notes,
    });
    if (!result.success) {
      const next: Errors = {};
      for (const issue of result.error.issues) {
        const field = issue.path[0];
        if (isFieldName(field) && next[field] === undefined) next[field] = issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    setLocation(result.data.location);
    onSubmit(result.data);
    // Keep the reporter and location: the next report usually comes from the same place.
    setDisasterType("");
    setIncidentType("");
    setUrgency(null);
    setPeople("");
    setNotes("");
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5" aria-label="Emergency report">
      <div>
        <label htmlFor="reporter-name" className="label-caps text-muted-foreground">
          Reporter name
        </label>
        <input
          id="reporter-name"
          className="field mt-1.5"
          value={name}
          maxLength={100}
          autoComplete="name"
          aria-invalid={errors.reporter_name ? "true" : "false"}
          aria-describedby={errors.reporter_name ? "reporter-name-error" : undefined}
          onChange={(event) => setName(event.target.value)}
        />
        <FieldError id="reporter-name-error" message={errors.reporter_name} />
      </div>

      <div>
        <label htmlFor="bengaluru-location" className="label-caps text-muted-foreground">
          Bengaluru pincode / locality
        </label>
        <BengaluruLocationCombobox
          id="bengaluru-location"
          value={location}
          onChange={setLocation}
          invalid={Boolean(errors.location)}
          describedBy={errors.location ? "location-error" : undefined}
        />
        <FieldError id="location-error" message={errors.location} />
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="disaster-type" className="label-caps text-muted-foreground">
            Disaster type
          </label>
          <select
            id="disaster-type"
            className="field mt-1.5"
            value={disasterType}
            aria-invalid={errors.disasterType ? "true" : "false"}
            aria-describedby={errors.disasterType ? "disaster-type-error" : undefined}
            onChange={(event) => setDisasterType(event.target.value)}
          >
            <option value="">Select a disaster...</option>
            {DISASTER_TYPES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
          <FieldError id="disaster-type-error" message={errors.disasterType} />
        </div>

        <div>
          <label htmlFor="incident-type" className="label-caps text-muted-foreground">
            Type of help needed
          </label>
          <select
            id="incident-type"
            className="field mt-1.5"
            value={incidentType}
            aria-invalid={errors.incident_type ? "true" : "false"}
            aria-describedby={errors.incident_type ? "incident-type-error" : undefined}
            onChange={(event) => setIncidentType(event.target.value)}
          >
            <option value="">Select a type…</option>
            {INCIDENT_TYPES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
          <FieldError id="incident-type-error" message={errors.incident_type} />
        </div>
      </div>

      <div>
        <label htmlFor="people-affected" className="label-caps text-muted-foreground">
          People affected
        </label>
        <input
          id="people-affected"
          className="field mt-1.5 font-mono"
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          value={people}
          aria-invalid={errors.people_affected ? "true" : "false"}
          aria-describedby={errors.people_affected ? "people-affected-error" : undefined}
          onChange={(event) => setPeople(event.target.value)}
        />
        <FieldError id="people-affected-error" message={errors.people_affected} />
      </div>

      <fieldset>
        <legend className="label-caps text-muted-foreground">Urgency level</legend>
        <div className="mt-1.5 grid grid-cols-5 gap-1.5">
          {URGENCY_LEVELS.map((level) => {
            const selected = urgency === level.value;
            return (
              <label
                key={level.value}
                className={cn(
                  "flex min-h-14 cursor-pointer flex-col items-center justify-center rounded-md border px-1 text-center transition-colors has-focus-visible:outline-2 has-focus-visible:outline-ring",
                  selected &&
                    level.value >= 4 &&
                    "border-critical bg-critical text-critical-foreground",
                  selected &&
                    level.value < 4 &&
                    "border-primary bg-primary text-primary-foreground",
                  !selected && "border-input bg-card hover:bg-secondary",
                )}
              >
                <input
                  type="radio"
                  name="urgency"
                  className="sr-only"
                  value={level.value}
                  checked={selected}
                  aria-label={`${level.value} — ${level.label}`}
                  onChange={() => setUrgency(level.value)}
                />
                <span className="font-display text-xl leading-none font-semibold">
                  {level.value}
                </span>
                <span className="mt-0.5 text-[0.6875rem] leading-tight">{level.label}</span>
              </label>
            );
          })}
        </div>
        <FieldError id="urgency-error" message={errors.urgency} />
      </fieldset>

      <div>
        <label htmlFor="notes" className="label-caps text-muted-foreground">
          Notes <span className="normal-case tracking-normal">(optional)</span>
        </label>
        <textarea
          id="notes"
          className="field mt-1.5 min-h-20"
          rows={2}
          maxLength={500}
          value={notes}
          aria-invalid={errors.notes ? "true" : "false"}
          onChange={(event) => setNotes(event.target.value)}
        />
        <FieldError id="notes-error" message={errors.notes} />
      </div>

      <Button
        type="submit"
        size="lg"
        className="h-12 w-full bg-accent text-base font-semibold text-accent-foreground hover:bg-accent/85"
      >
        Submit report
      </Button>
      <p className="text-sm text-muted-foreground">
        Reports are saved on this device first, then sent when the network allows.
      </p>
    </form>
  );
}
