import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { appendDiceRoll, rollDice, type DiceRollResponse } from "../api";
import { useTerms } from "../terminology";

export interface ActiveSessionTarget {
  campaignSlug: string;
  sessionSlug: string;
  sessionTitle?: string;
}

export interface DiceHistoryEntry {
  id: string;
  timestamp: string;
  result: DiceRollResponse;
}

export interface RollOptions {
  label?: string;
  appendToSession?: boolean;
  openDrawer?: boolean;
}

export interface DiceRollerContextValue {
  isOpen: boolean;
  open: () => void;
  close: () => void;
  toggle: () => void;
  history: DiceHistoryEntry[];
  autoAppend: boolean;
  setAutoAppend: (value: boolean) => void;
  activeSession: ActiveSessionTarget | null;
  setActiveSession: Dispatch<SetStateAction<ActiveSessionTarget | null>>;
  rolling: boolean;
  error: string | null;
  roll: (
    expression: string,
    options?: RollOptions
  ) => Promise<DiceRollResponse | null>;
  appendEntryToSession: (entryId: string) => Promise<void>;
  clearHistory: () => void;
}

const DiceRollerContext = createContext<DiceRollerContextValue | null>(null);

let _entryCounter = 0;

function nextEntryId(): string {
  _entryCounter += 1;
  return `roll-${Date.now()}-${_entryCounter}`;
}

export function DiceRollerProvider({ children }: { children: ReactNode }) {
  const terms = useTerms();
  const [isOpen, setIsOpen] = useState(false);
  const [history, setHistory] = useState<DiceHistoryEntry[]>([]);
  const [autoAppend, setAutoAppend] = useState(false);
  const [activeSession, setActiveSession] = useState<ActiveSessionTarget | null>(
    null
  );
  const [rolling, setRolling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);
  const toggle = useCallback(() => setIsOpen((v) => !v), []);

  const roll = useCallback(
    async (
      expression: string,
      options: RollOptions = {}
    ): Promise<DiceRollResponse | null> => {
      const trimmed = expression.trim();
      if (!trimmed) {
        setError("Enter a dice expression (e.g. 1d20+5, 2d20kh1, 4d6dl1).");
        return null;
      }
      if (options.openDrawer) {
        setIsOpen(true);
      }
      const shouldAppend =
        (options.appendToSession ?? autoAppend) && activeSession !== null;

      setRolling(true);
      setError(null);
      try {
        const result = await rollDice({
          expression: trimmed,
          label: options.label,
          campaign_id: shouldAppend ? activeSession.campaignSlug : undefined,
          session_id: shouldAppend ? activeSession.sessionSlug : undefined,
          append_to_session: shouldAppend,
        });
        const entry: DiceHistoryEntry = {
          id: nextEntryId(),
          timestamp: new Date().toISOString(),
          result,
        };
        setHistory((prev) => [entry, ...prev]);
        return result;
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to roll dice."
        );
        return null;
      } finally {
        setRolling(false);
      }
    },
    [autoAppend, activeSession]
  );

  const appendEntryToSession = useCallback(
    async (entryId: string): Promise<void> => {
      if (!activeSession) {
        setError(`Open a ${terms.session} to log rolls to its Play Log.`);
        return;
      }
      const target = history.find((e) => e.id === entryId);
      if (!target || target.result.appended_to_session) return;

      setError(null);
      try {
        const updated = await appendDiceRoll({
          campaign_id: activeSession.campaignSlug,
          session_id: activeSession.sessionSlug,
          roll: target.result,
        });
        setHistory((prev) =>
          prev.map((e) => (e.id === entryId ? { ...e, result: updated } : e))
        );
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : `Failed to log roll to ${terms.session}.`
        );
      }
    },
    [activeSession, history, terms.session]
  );

  const clearHistory = useCallback(() => {
    setHistory([]);
    setError(null);
  }, []);

  const value = useMemo<DiceRollerContextValue>(
    () => ({
      isOpen,
      open,
      close,
      toggle,
      history,
      autoAppend,
      setAutoAppend,
      activeSession,
      setActiveSession,
      rolling,
      error,
      roll,
      appendEntryToSession,
      clearHistory,
    }),
    [
      isOpen,
      open,
      close,
      toggle,
      history,
      autoAppend,
      activeSession,
      rolling,
      error,
      roll,
      appendEntryToSession,
      clearHistory,
    ]
  );

  return (
    <DiceRollerContext.Provider value={value}>
      {children}
    </DiceRollerContext.Provider>
  );
}

export function useDiceRoller(): DiceRollerContextValue {
  const ctx = useContext(DiceRollerContext);
  if (!ctx) {
    throw new Error("useDiceRoller must be used within a DiceRollerProvider");
  }
  return ctx;
}

export function useOptionalDiceRoller(): DiceRollerContextValue | null {
  return useContext(DiceRollerContext);
}
