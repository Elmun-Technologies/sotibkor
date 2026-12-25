"use client";

import { useEffect, useState } from "react";
import type { CompaniesReport } from "@/lib/analytics/report";
import { adminFetch } from "./AdminShell";

export function useCompanies() {
  const [state, setState] = useState<"loading" | "ready" | "error" | "forbidden" | "unauthorized">("loading");
  const [data, setData] = useState<CompaniesReport | null>(null);
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    let alive = true;
    setState("loading");
    adminFetch<CompaniesReport>("/api/admin/companies").then((r) => {
      if (!alive) return;
      setState(r.state);
      if (r.data) setData(r.data);
    });
    return () => {
      alive = false;
    };
  }, [nonce]);
  return { state, data, reload: () => setNonce((n) => n + 1) };
}

