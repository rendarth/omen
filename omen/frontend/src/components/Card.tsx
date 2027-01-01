import { CSSProperties, ReactNode } from "react";

export type CardVariant = "default" | "elevated" | "dm-only" | "npc-scoped";
export type CardPadding = "none" | "sm" | "md" | "lg";
export type CardElement = "section" | "article" | "aside" | "div";
export type CardTitleElement = "h2" | "h3" | "h4";

export interface CardProps {
  as?: CardElement;
  variant?: CardVariant;
  padding?: CardPadding;
  title?: ReactNode;
  titleAs?: CardTitleElement;
  subtitle?: ReactNode;
  header?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  className?: string;
  bodyClassName?: string;
  style?: CSSProperties;
  "aria-label"?: string;
  "data-testid"?: string;
}

const PADDING_CLASS: Record<CardPadding, string> = {
  none: "",
  sm: "p-3.5",
  md: "p-5",
  lg: "p-6",
};

const VARIANT_STYLE: Record<CardVariant, CSSProperties> = {
  default: {
    backgroundColor: "var(--bg-surface)",
    borderColor: "var(--border-subtle)",
    borderRadius: "var(--radius-md)",
  },
  elevated: {
    backgroundColor: "var(--bg-elevated)",
    borderColor: "var(--border-subtle)",
    borderRadius: "var(--radius-md)",
  },
  "dm-only": {
    backgroundColor: "var(--spoiler-dm-bg)",
    borderColor: "var(--border-subtle)",
    borderLeftColor: "var(--spoiler-dm-border)",
    borderRadius: "var(--radius-md)",
  },
  "npc-scoped": {
    backgroundColor: "var(--spoiler-npc-bg)",
    borderColor: "var(--border-subtle)",
    borderLeftColor: "var(--spoiler-npc-border)",
    borderRadius: "var(--radius-md)",
  },
};

export function Card({
  as: Component = "section",
  variant = "default",
  padding = "md",
  title,
  titleAs: TitleComponent = "h3",
  subtitle,
  header,
  actions,
  children,
  className = "",
  bodyClassName = "",
  style,
  "aria-label": ariaLabel,
  "data-testid": dataTestId,
}: CardProps) {
  const isAccentBorder = variant === "dm-only" || variant === "npc-scoped";
  const borderClass = isAccentBorder ? "border border-l-2" : "border";
  const hasHeader = Boolean(header || title || subtitle || actions);

  return (
    <Component
      aria-label={ariaLabel}
      data-testid={dataTestId}
      data-card-variant={variant}
      className={`min-w-0 max-w-full ${borderClass} ${PADDING_CLASS[padding]} ${className}`.trim()}
      style={{
        ...VARIANT_STYLE[variant],
        ...style,
      }}
    >
      {hasHeader && (
        <div
          className={`flex flex-wrap items-start justify-between gap-3 ${children ? "mb-4" : ""}`}
        >
          {header ? (
            <div className="min-w-0 flex-1">{header}</div>
          ) : (
            <div className="min-w-0 flex-1">
              {title && (
                <TitleComponent
                  className="text-base font-semibold leading-snug break-words"
                  style={{
                    fontFamily: "var(--font-display)",
                    color: "var(--text-primary)",
                  }}
                >
                  {title}
                </TitleComponent>
              )}
              {subtitle && (
                <div
                  className="mt-0.5 text-xs break-words"
                  style={{ color: "var(--text-muted)" }}
                >
                  {subtitle}
                </div>
              )}
            </div>
          )}
          {actions && (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {actions}
            </div>
          )}
        </div>
      )}
      {children && (
        <div className={`min-w-0 ${bodyClassName}`.trim()}>{children}</div>
      )}
    </Component>
  );
}
