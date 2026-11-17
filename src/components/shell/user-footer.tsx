import { LogOut } from "lucide-react";
import { cookies } from "next/headers";
import { signOut } from "@/auth";
import { HOME_COOKIE } from "@/lib/auth/home-cookie";
import { Avatar } from "@/components/ui";

/** Signed-in account at the foot of the sidebar (Figma "Signed-in account"). */
export function UserFooter({ name, subtitle, photoUrl }: { name: string; subtitle: string; photoUrl?: string | null }) {
  return (
    <div className="flex h-11 shrink-0 items-center gap-2">
      <Avatar name={name} src={photoUrl} size={32} className="bg-white/15 text-white" />
      <div className="min-w-0 flex-1 leading-4">
        <p className="truncate text-xs font-semibold">{name}</p>
        <p className="mt-0.5 truncate text-[10px] text-[#9fbcdf]">{subtitle}</p>
      </div>
      <form
        action={async () => {
          "use server";
          (await cookies()).delete(HOME_COOKIE);
          await signOut({ redirectTo: "/login" });
        }}
      >
        <button type="submit" aria-label="Sign out" title="Sign out" className="flex h-8 w-6 items-center justify-center rounded-md text-side-text hover:text-white">
          <LogOut className="size-5" strokeWidth={1.75} />
        </button>
      </form>
    </div>
  );
}
