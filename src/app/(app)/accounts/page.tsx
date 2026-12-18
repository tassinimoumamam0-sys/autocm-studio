import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { getEnvReport } from "@/lib/env-check";
import { getPublicYouTubeAccount } from "@/lib/youtube";
import { AccountsClient } from "@/components/accounts/accounts-client";
import type { NoticeState } from "@/components/notice";

export const metadata: Metadata = { title: "Mes comptes" };
export const dynamic = "force-dynamic";

const OAUTH_KEYS = ["NEXT_PUBLIC_APP_URL", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"];

function buildRedirectUri(): string | null {
  const raw = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return `${url.origin}/api/auth/social/youtube/callback`;
  } catch {
    return null;
  }
}

export default async function AccountsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const [youtube, envItems] = await Promise.all([getPublicYouTubeAccount(user.id), Promise.resolve(getEnvReport())]);
  const oauthEnvItems = envItems.filter((item) => OAUTH_KEYS.includes(item.key));

  let initialNotice: NoticeState | null = null;
  if (params.youtube === "connected") {
    const channel = typeof params.channel === "string" ? params.channel : null;
    initialNotice = {
      kind: "success",
      message: channel
        ? `Chaîne « ${channel} » connectée avec succès. AutoCM est prêt à publier.`
        : "Chaîne YouTube connectée avec succès.",
    };
  } else if (params.youtube === "error") {
    const message = typeof params.message === "string" ? params.message : "La connexion YouTube a échoué.";
    initialNotice = { kind: "error", message };
  }

  return (
    <AccountsClient
      youtube={youtube}
      oauthEnvItems={oauthEnvItems}
      redirectUri={buildRedirectUri()}
      initialNotice={initialNotice}
    />
  );
}
