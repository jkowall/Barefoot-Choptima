import type { ButtonHTMLAttributes, ReactNode } from "react";

export type ButtonVariant = "primary" | "secondary" | "quiet" | "destructive";
export type ButtonSize = "default" | "large";

export type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> & {
  /**
   * primary: gold, the one action that moves the diver forward. secondary: outlined. quiet: text
   * only. destructive: a neutral outline for removing or deleting, always with the delete icon; no button is ever red.
   */
  readonly variant?: ButtonVariant;
  /** large is 56 px tall, for the runner's primary action. Every size is at least 44 px. */
  readonly size?: ButtonSize;
  readonly icon?: ReactNode;
  /** Stretch to the container's width. */
  readonly block?: boolean;
  readonly className?: string;
  readonly children: ReactNode;
};

export function Button({ variant = "secondary", size = "default", icon, block, className, children, type = "button", ...rest }: ButtonProps) {
  const classes = ["bf-button", `bf-button--${variant}`, size === "large" ? "bf-button--large" : "", block ? "bf-button--block" : "", className ?? ""]
    .filter(Boolean)
    .join(" ");
  return (
    <button className={classes} type={type} {...rest}>
      {icon}
      <span className="bf-button__label">{children}</span>
    </button>
  );
}

export type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children" | "aria-label"> & {
  /** The accessible name. Required: an icon alone names nothing. */
  readonly label: string;
  readonly icon: ReactNode;
  readonly variant?: "secondary" | "quiet";
  readonly className?: string;
};

export function IconButton({ label, icon, variant = "secondary", className, type = "button", ...rest }: IconButtonProps) {
  return (
    <button aria-label={label} className={["bf-icon-button", `bf-icon-button--${variant}`, className ?? ""].filter(Boolean).join(" ")} type={type} {...rest}>
      {icon}
    </button>
  );
}
