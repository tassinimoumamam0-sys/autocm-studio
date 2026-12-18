import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { AuthScreen } from "@/components/auth/auth-screen";

export const metadata: Metadata = { title: "Connexion" };
export const dynamic = "force-dynamic";

function sanitizeNext(value: unknown): string {
  if (typeof value !== "string") return "/";
  if (!value.startsWith("/") || value.startsWith("//")) return "/";
  return value;
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  let user = null;
  try {
    user = await getCurrentUser();
  } catch {
    // Base non configurée : on affiche quand même le formulaire.
  }
  if (user) redirect("/");

  const params = await searchParams;
  return (
    <AuthScreen
      mode="login"
      nextPath={sanitizeNext(params.next)}
      configIssue={params.config === "1"}
    />
  );
}
