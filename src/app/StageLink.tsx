import type { ReactNode } from "react";
import { ChevronLeftIcon } from "../ui";
import { navigate } from "./hooks";
import { openSettingsSection } from "./store";
import { NAV } from "./words";

function StageLink({ to, className, children }: { readonly to: "today" | "settings" | "status"; readonly className: string; readonly children: ReactNode }) {
  return (
    <a
      className={`bf-stage__link ${className}`}
      href={`#/${to}`}
      onClick={(event) => {
        event.preventDefault();
        if (to === "settings") openSettingsSection(undefined);
        navigate(to);
      }}
    >
      {children}
    </a>
  );
}

/** The way back to the screen this one was opened from, named by where it goes. */
export function BackLink({ to }: { readonly to: "today" | "settings" | "status" }) {
  return <StageLink className="bf-stage__back" to={to}><ChevronLeftIcon /><span>{NAV[to]}</span></StageLink>;
}
