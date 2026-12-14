import { redirect } from "next/navigation";

import UsersMainPage from "@/components/users/UsersMainPage";
import { getUser } from "@/lib/providers/auth";

export default async function UsersPage() {
  const user = await getUser();
  if (!user?.is_admin) redirect("/");

  return <UsersMainPage />;
}
