import { Suspense } from "react";
import { Loading } from "@/components/Loading";
import { AuthGate } from "@/components/AuthGate";
import { getUser } from "@/lib/providers/auth";
import { redirect } from "next/navigation";

export default async function UsersLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getUser();

  if (user === null || user.is_admin !== true) {
    redirect("/"); //unauthorized
  }

  return (
    <AuthGate admin userId={user.user_id} redirectTo="/">
      <Suspense fallback={<Loading />}>{children}</Suspense>
    </AuthGate>
  );
}
