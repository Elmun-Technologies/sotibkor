"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { currentTouch, track } from "@/lib/analytics/client";

/** Har sahifa o'tishida `page_view` yuboradi. Admin va texnik sahifalar hisoblanmaydi. */
export function AnalyticsTracker() {
  const pathname = usePathname();
  useEffect(() => {
    if (!pathname || pathname.startsWith("/admin") || pathname.startsWith("/auth")) return;
    track("page_view", {}, { path: pathname, touch: currentTouch() });
  }, [pathname]);
  return null;
}
