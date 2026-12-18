import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { AuthScreen } from "@/components/auth/auth-screen";

export const metadata: Metadata = { title: "Créer un compte" };
export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  let user = null;
  try {
    user = await getCurrentUser();
  } catch {
    // Si la base n'est pas joignable, le formulaire s'affiche et l'erreur sera renvoyée à l'inscription.
  }
  if (user) redirect("/");
  return <AuthScreen mode="register" />;
}
