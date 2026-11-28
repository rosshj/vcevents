"use client";

import { Search } from "@/components/nucleo";
import { cn } from "@/lib/utils";

/** The search field: card fill at rest, raised while focused or filled. */
export function SearchField({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <label
      className={cn(
        "flex h-[46px] items-center gap-2.5 rounded-2xl px-3.5 transition-colors focus-within:bg-raised",
        value ? "bg-raised" : "bg-card"
      )}
    >
      <Search
        className={cn(
          "h-[18px] w-[18px] shrink-0",
          value ? "text-ink-2" : "text-ink-3"
        )}
      />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-full min-w-0 flex-1 bg-transparent text-base text-ink placeholder:text-ink-3 focus:outline-none focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden"
      />
    </label>
  );
}
