import { useState, type KeyboardEvent } from "react";

import {
  findLocationByPincode,
  parseLocationParts,
  searchBengaluruLocations,
  type BengaluruLocation,
} from "@/lib/bengaluru-locations";
import { cn } from "@/lib/utils";

interface BengaluruLocationComboboxProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  describedBy?: string | undefined;
}

export function BengaluruLocationCombobox({
  id = "bengaluru-location",
  value,
  onChange,
  invalid = false,
  describedBy,
}: BengaluruLocationComboboxProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const matches = searchBengaluruLocations(value);
  const visibleMatches = matches.slice(0, 40);
  const selectedParts = parseLocationParts(value);
  const isExactMatch = Boolean(
    selectedParts.pincode &&
      findLocationByPincode(selectedParts.pincode)?.label === value.trim(),
  );

  const selectOption = (loc: BengaluruLocation) => {
    onChange(loc.label);
    setOpen(false);
    setActiveIndex(0);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      setOpen(true);
      return;
    }
    if (!open || visibleMatches.length === 0) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % visibleMatches.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + visibleMatches.length) % visibleMatches.length);
    } else if (event.key === "Enter") {
      const picked = visibleMatches[activeIndex] ?? visibleMatches[0];
      if (picked) {
        event.preventDefault();
        selectOption(picked);
      }
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div className="relative mt-1.5">
      <div className="relative flex items-center">
        <input
          id={id}
          type="text"
          role="combobox"
          autoComplete="off"
          aria-expanded={open}
          aria-controls={`${id}-listbox`}
          aria-autocomplete="list"
          aria-activedescendant={
            open && visibleMatches[activeIndex]
              ? `${id}-option-${visibleMatches[activeIndex].pincode}`
              : undefined
          }
          aria-invalid={invalid ? "true" : "false"}
          aria-describedby={describedBy}
          placeholder="Search pincode (560004) or area (Jayanagar, Whitefield)…"
          className={cn("field pr-16", isExactMatch && "font-medium")}
          value={value}
          maxLength={200}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            const exactPin = findLocationByPincode(value.trim());
            if (exactPin) {
              onChange(exactPin.label);
            }
            setOpen(false);
          }}
          onChange={(event) => {
            onChange(event.target.value);
            setOpen(true);
            setActiveIndex(0);
          }}
          onKeyDown={handleKeyDown}
        />
        {value.length > 0 ? (
          <button
            type="button"
            aria-label="Clear location"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              onChange("");
              setOpen(true);
              setActiveIndex(0);
            }}
            className="absolute right-2 rounded-sm border border-input bg-secondary px-1.5 py-0.5 font-mono text-[0.6875rem] text-muted-foreground hover:text-foreground"
          >
            Clear
          </button>
        ) : null}
      </div>

      {isExactMatch && selectedParts.pincode ? (
        <p className="mt-1 flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
          <span className="rounded-sm border border-input bg-secondary px-1.5 py-0.5 font-semibold text-foreground">
            {selectedParts.pincode}
          </span>
          <span className="truncate">{selectedParts.areaText}</span>
        </p>
      ) : null}

      {open ? (
        <div
          id={`${id}-listbox`}
          role="listbox"
          aria-label="Bengaluru pincodes and areas"
          className="absolute z-50 mt-1 max-h-60 w-full overflow-y-auto rounded-md border border-input bg-card py-1 shadow-lg"
        >
          {visibleMatches.length === 0 ? (
            <p className="px-3 py-2 text-sm text-muted-foreground">
              No matching Bengaluru pincode or locality found.
            </p>
          ) : (
            visibleMatches.map((loc, index) => {
              const active = index === activeIndex;
              return (
                <button
                  key={loc.pincode}
                  type="button"
                  id={`${id}-option-${loc.pincode}`}
                  role="option"
                  aria-selected={value.trim() === loc.label}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    selectOption(loc);
                  }}
                  onMouseEnter={() => setActiveIndex(index)}
                  className={cn(
                    "flex w-full cursor-pointer items-start gap-2.5 px-3 py-2 text-left text-sm transition-colors",
                    active ? "bg-accent text-accent-foreground" : "hover:bg-secondary",
                  )}
                >
                  <span
                    className={cn(
                      "mt-0.5 shrink-0 rounded-sm border px-1.5 py-0.5 font-mono text-xs font-semibold",
                      active
                        ? "border-accent-foreground/30 bg-card/80 text-foreground"
                        : "border-input bg-secondary text-foreground",
                    )}
                  >
                    {loc.pincode}
                  </span>
                  <span className="min-w-0 flex-1 leading-snug">{loc.areas.join(", ")}</span>
                </button>
              );
            })
          )}
        </div>
      ) : null}
    </div>
  );
}
