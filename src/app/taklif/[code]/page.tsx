/**
 * /taklif/<kod> — xodimni kompaniyaga taklif qilish sahifasi.
 * Server: kompaniya nomini service key bilan o'qiydi (faqat nom va jamoa).
 * Rozilik matni va "qo'shilish" tugmasi — JoinInvite (mijoz).
 */

import type { Metadata } from "next";
import { getMessages } from "@/i18n";
import { INVITE_CODE_RE } from "@/lib/org";
import { previewInvite } from "@/lib/db/org";
import { JoinInvite } from "@/components/org/JoinInvite";

export const dynamic = "force-dynamic";

const o = getMessages().org;

export const metadata: Metadata = {
  title: "Taklif · Sotibkor",
  robots: { index: false, follow: false },
};

export default async function InvitePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  let invite: Awaited<ReturnType<typeof previewInvite>> = null;
  if (INVITE_CODE_RE.test(code)) {
    try {
      invite = await previewInvite(code);
    } catch {
      invite = null;
    }
  }
  return (
    <main className="mx-auto flex min-h-[80vh] max-w-xl flex-col justify-center px-6 py-16">
      {invite ? (
        <JoinInvite code={code} org={invite.org} team={invite.team} />
      ) : (
        <p className="text-center text-lg text-muted">{o.joinInvalid}</p>
      )}
    </main>
  );
}
