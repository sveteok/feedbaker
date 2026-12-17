"use client";

import { SvgLogo } from "@/components/Svg";
import { MenuLink } from "@/components/Ui";
import { useAuth } from "@/lib/providers/AuthContext";

export default function NavBar() {
  const { status, user, retry } = useAuth();
  return (
    <nav
      className="min-w-xs bg-amber-100 text-amber-800 flex justify-between sticky top-0 xshadow-sm overflow-hidden
         z-20 xxborder-b-4 border-amber-800/20"
    >
      <MenuLink href="/">
        <SvgLogo />
        <span className="hidden sm:block">Feedbaker</span>
      </MenuLink>
      <MenuLink href="/sites">Sites</MenuLink>
      {user?.is_admin && <MenuLink href="/users">Users</MenuLink>}
      <MenuLink href="/help">Help</MenuLink>
      <div className="flex-1 border-b-4 pb-3 border-amber-800/10"></div>
      <div className="grid w-22 shrink-0 [&>a]:justify-center">
        {status === "authenticated" && <MenuLink href="/profile">Profile</MenuLink>}
        {status === "unauthenticated" && <MenuLink href="/login">Sign In</MenuLink>}
        {status === "loading" && (
          <div className="grid place-items-center border-b-4 border-amber-800/10" role="status" aria-label="Checking sign-in status">
            <span className="h-4 w-12 rounded bg-amber-800/15 motion-safe:animate-pulse" aria-hidden="true" />
          </div>
        )}
        {status === "error" && (
          <button
            type="button"
            onClick={retry}
            className="cursor-pointer border-b-4 border-amber-800/10 text-sm hover:bg-white/50"
            aria-label="Unable to check sign-in status. Try again"
          >
            Try again
          </button>
        )}
      </div>
    </nav>
  );
}
