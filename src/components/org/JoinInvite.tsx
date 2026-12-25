"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { useRouter } from "next/navigation";
import { getMessages } from "@/i18n";
import { Button } from "@/components/ui";

const o = getMessages().org;

export function JoinInvite({ code, org, team }: { code: string; org: string; team: string | null }) {
  const router = useRouter();
  const [status, setStatus] = useState<"idle" | "busy" | "done" | "already" | "error">("idle");
  const [error, setError] = useState("");

  const join = async () => {
    setStatus("busy");
    try {
      const res = await fetch("/api/org/join", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code }),
      });
      if (res.status === 401) {
        router.push(`/boshlash?next=${encodeURIComponent(`/taklif/${code}`)}`);
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { already?: boolean; error?: string };
      if (!res.ok) {
        const map = o.errors as Record<string, string>;
        setError((data.error && map[data.error]) || map.generic);
        setStatus("error");
        return;
      }
      setStatus(data.already ? "already" : "done");
    } catch {
      setError(o.errors.generic);
      setStatus("error");
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-3xl leading-tight text-foreground">{o.joinTitle.replace("{org}", org)}</h1>
        {team && <p className="mt-2 text-muted">{o.joinTeam.replace("{team}", team)}</p>}
      </div>
      {status === "done" || status === "already" ? (
        <div className="flex flex-col gap-4">
          <p className="text-lg text-foreground">{status === "done" ? o.joinDone.replace("{org}", org) : o.joinAlready}</p>
          <div>
            <Button href="/dars">{o.joinGoTrain}</Button>
          </div>
        </div>
      ) : (
        <>
          <div className="rounded-2xl border border-border p-5">
            <p className="font-medium text-foreground">{o.joinWhat}</p>
            <ul className="mt-3 flex flex-col gap-2 text-sm text-foreground">
              {o.joinSees.map((line) => (
                <li key={line} className="flex gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                  {line}
                </li>
              ))}
            </ul>
            <p className="mt-4 text-sm text-muted">{o.joinNotSees}</p>
          </div>
          {error && <p className="text-sm text-[color:var(--bad)]">{error}</p>}
          <div>
            <Button onClick={() => void join()} disabled={status === "busy"}>
              {status === "busy" ? o.loading : o.joinBtn}
            </Button>
          </div>
        </>
      )}
    </motion.div>
  );
}
