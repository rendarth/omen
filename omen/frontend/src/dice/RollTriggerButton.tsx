import type { CSSProperties, ReactNode } from "react";
import { useOptionalDiceRoller } from "./DiceRollerContext";

const DICE_EXPR_RE =
  /\b(\d*d\d+(?:kh\d+|kl\d+|dh\d+|dl\d+)?(?:\s*[+-]\s*\d+)?)\b/i;
const SIGNED_MOD_RE = /(^|[\s(])([+-]\s*\d+)\b/;
const PLAIN_INT_RE = /^-?\d+$/;

/**
 * Convert a tabletop stat, modifier, or attack string into a valid dice expression.
 * - Explicit dice expressions (e.g. "2d6+2", "Claw: +4, 1d6+2") -> extracted dice expression
 * - Signed modifiers (e.g. "+3", "-1", "Bite +5") -> "1d20+3", "1d20-1", "1d20+5"
 * - Plain numbers (e.g. 4, 0, -2) -> "1d20+4", "1d20", "1d20-2"
 * - Fallback -> "1d20"
 */
export function formatStatRollExpression(
  raw: string | number | boolean | null | undefined
): string {
  if (raw === null || raw === undefined || typeof raw === "boolean") {
    return "1d20";
  }

  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw === 0) return "1d20";
    const rounded = Math.trunc(raw);
    return rounded > 0 ? `1d20+${rounded}` : `1d20${rounded}`;
  }

  const text = raw.trim();
  if (!text) return "1d20";

  const diceMatch = text.match(DICE_EXPR_RE);
  if (diceMatch) {
    return diceMatch[1].replace(/\s+/g, "");
  }

  const modMatch = text.match(SIGNED_MOD_RE);
  if (modMatch) {
    const mod = modMatch[2].replace(/\s+/g, "");
    const parsed = Number.parseInt(mod, 10);
    if (Number.isNaN(parsed) || parsed === 0) return "1d20";
    return parsed > 0 ? `1d20+${parsed}` : `1d20${parsed}`;
  }

  if (PLAIN_INT_RE.test(text)) {
    const parsed = Number.parseInt(text, 10);
    if (parsed === 0) return "1d20";
    return parsed > 0 ? `1d20+${parsed}` : `1d20${parsed}`;
  }

  return "1d20";
}

export interface RollTriggerButtonProps {
  /** Raw stat, modifier, or attack value used to derive the dice expression. */
  value?: string | number | boolean | null;
  /** Explicit dice expression override (bypasses formatStatRollExpression). */
  expression?: string;
  /** Roll label shown in the Dice Roller drawer (e.g. "Aria — Athletics"). */
  rollLabel: string;
  /** Optional accessible label override; defaults to `Roll ${rollLabel}`. */
  ariaLabel?: string;
  /** Optional tooltip override; defaults to `Roll ${expr}`. */
  title?: string;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}

/**
 * Reusable accessible click-to-roll trigger.
 * When rendered inside a DiceRollerProvider, renders a button that rolls the
 * derived expression and opens the Dice Roller drawer. When rendered outside
 * a provider, falls back to a plain non-interactive wrapper.
 */
export function RollTriggerButton({
  value,
  expression,
  rollLabel,
  ariaLabel,
  title,
  className,
  style,
  children,
}: RollTriggerButtonProps) {
  const roller = useOptionalDiceRoller();
  const expr = expression ?? formatStatRollExpression(value);

  if (!roller) {
    return (
      <span className={className} style={style}>
        {children}
      </span>
    );
  }

  return (
    <button
      type="button"
      aria-label={ariaLabel ?? `Roll ${rollLabel}`}
      title={title ?? `Roll ${expr}`}
      onClick={() => void roller.roll(expr, { label: rollLabel, openDrawer: true })}
      className={className}
      style={style}
    >
      {children}
    </button>
  );
}
