"use client";

import { useEffect, useState } from "react";
import { getMessages } from "@/i18n";
import { NICHES, NICHE_CATEGORIES, getTrackNiche, setTrackNiche } from "@/lib/scenario";
import { track } from "@/lib/analytics/client";

const t = getMessages().dars;

/** Darslar qaysi sohada o'tilishini tanlash (har soha uchun o'z dars yo'li). */
export function TrackNichePicker({ onChange }: { onChange?: (key: string | null) => void }) {
  const [value, setValue] = useState("");
  useEffect(() => {
    setValue(getTrackNiche()?.key ?? "");
  }, []);

  return (
    <label className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
      <span className="text-sm text-muted">{t.trackLabel}</span>
      <select
        value={value}
        onChange={(e) => {
          const key = e.target.value || null;
          setValue(e.target.value);
          setTrackNiche(key);
          if (key) track("niche_selected", { niche: key, category: NICHES.find((n) => n.key === key)?.category });
          onChange?.(key);
        }}
        className="rounded-full border border-border bg-surface px-4 py-2 text-sm outline-none focus:border-foreground/40"
      >
        <option value="">{t.trackGeneral}</option>
        {Object.entries(NICHE_CATEGORIES).map(([cat, label]) => (
          <optgroup key={cat} label={label}>
            {NICHES.filter((n) => n.category === cat).map((n) => (
              <option key={n.key} value={n.key}>
                {n.title}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}
