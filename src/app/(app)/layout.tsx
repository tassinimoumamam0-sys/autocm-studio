import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { ConfigError } from "@/lib/errors";
import { AppShell } from "@/components/app-shell";
import { ConfigErrorScreen } from "@/components/config-error-screen";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: ReactNode }) {
  let user = null;
  try {
    user = await getCurrentUser();
  } catch (error) {
    if (error instanceof ConfigError) {
      return <ConfigErrorScreen message={error.message} />;
    }
    throw error;
  }
  if (!user) {
    redirect("/login");
  }
  return <AppShell user={{ name: user.name, email: user.email }}>{children}</AppShell>;
}
