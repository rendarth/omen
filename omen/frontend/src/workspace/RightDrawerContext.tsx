import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { SynthesisAgent, SynthesisRole } from "../api";

export type CreateEntityKind =
  | "npc"
  | "pc"
  | "plot-thread"
  | "quest"
  | "session"
  | "sourcebook";

export interface PeekEntityData {
  name: string;
  kind: string;
  subtitle?: string;
  summary?: string;
  dmOnlyNotes?: string;
  stats?: Array<{ label: string; value: string }>;
}

export interface SynthesisTarget {
  campaignSlug: string;
  entityType: "session" | "plot-thread";
  entitySlug: string;
  entityTitle?: string;
  agents?: SynthesisAgent[];
  campaignDefaultAgents?: Partial<Record<SynthesisRole, string>> | null;
  profileDefaultAgents?: Partial<Record<SynthesisRole, string>> | null;
  onAppendToDmNotes?: (draft: string) => Promise<void> | void;
}

export type RightDrawerTab = "peek" | "synthesis" | "create";

export interface RightDrawerContextValue {
  isOpen: boolean;
  activeTab: RightDrawerTab;
  peekEntity: PeekEntityData | null;
  synthesisTarget: SynthesisTarget | null;
  createKind: CreateEntityKind;
  lastCreated: { kind: CreateEntityKind; version: number } | null;
  setCreateKind: (kind: CreateEntityKind) => void;
  notifyCreated: (kind: CreateEntityKind) => void;
  openPeek: (entity: PeekEntityData) => void;
  openSynthesis: (target?: SynthesisTarget) => void;
  openCreate: (kind?: CreateEntityKind) => void;
  setActiveTab: (tab: RightDrawerTab) => void;
  registerSynthesisTarget: (target: SynthesisTarget | null) => void;
  close: () => void;
}

const RightDrawerContext = createContext<RightDrawerContextValue | null>(null);

export function RightDrawerProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<RightDrawerTab>("peek");
  const [peekEntity, setPeekEntity] = useState<PeekEntityData | null>(null);
  const [registeredSynthesisTarget, setRegisteredSynthesisTarget] =
    useState<SynthesisTarget | null>(null);
  const [explicitSynthesisTarget, setExplicitSynthesisTarget] =
    useState<SynthesisTarget | null>(null);
  const [createKind, setCreateKind] = useState<CreateEntityKind>("npc");
  const [lastCreated, setLastCreated] = useState<{
    kind: CreateEntityKind;
    version: number;
  } | null>(null);

  const notifyCreated = useCallback((kind: CreateEntityKind) => {
    setLastCreated((prev) => ({
      kind,
      version: (prev?.version ?? 0) + 1,
    }));
  }, []);

  const openPeek = useCallback((entity: PeekEntityData) => {
    setPeekEntity(entity);
    setActiveTab("peek");
    setIsOpen(true);
  }, []);

  const openSynthesis = useCallback((target?: SynthesisTarget) => {
    if (target) {
      setExplicitSynthesisTarget(target);
    }
    setActiveTab("synthesis");
    setIsOpen(true);
  }, []);

  const openCreate = useCallback((kind?: CreateEntityKind) => {
    if (kind) {
      setCreateKind(kind);
    }
    setActiveTab("create");
    setIsOpen(true);
  }, []);

  const registerSynthesisTarget = useCallback(
    (target: SynthesisTarget | null) => {
      setRegisteredSynthesisTarget((prev) => {
        if (prev === target) return prev;
        if (
          prev &&
          target &&
          prev.campaignSlug === target.campaignSlug &&
          prev.entityType === target.entityType &&
          prev.entitySlug === target.entitySlug &&
          prev.entityTitle === target.entityTitle &&
          prev.agents === target.agents &&
          prev.campaignDefaultAgents === target.campaignDefaultAgents &&
          prev.profileDefaultAgents === target.profileDefaultAgents
        ) {
          return prev;
        }
        return target;
      });
      if (target === null) {
        setExplicitSynthesisTarget((prev) => (prev === null ? prev : null));
      }
    },
    []
  );

  const close = useCallback(() => {
    setIsOpen(false);
  }, []);

  const synthesisTarget = explicitSynthesisTarget ?? registeredSynthesisTarget;

  const value = useMemo<RightDrawerContextValue>(
    () => ({
      isOpen,
      activeTab,
      peekEntity,
      synthesisTarget,
      createKind,
      lastCreated,
      setCreateKind,
      notifyCreated,
      openPeek,
      openSynthesis,
      openCreate,
      setActiveTab,
      registerSynthesisTarget,
      close,
    }),
    [
      isOpen,
      activeTab,
      peekEntity,
      synthesisTarget,
      createKind,
      lastCreated,
      setCreateKind,
      notifyCreated,
      openPeek,
      openSynthesis,
      openCreate,
      registerSynthesisTarget,
      close,
    ]
  );

  return (
    <RightDrawerContext.Provider value={value}>
      {children}
    </RightDrawerContext.Provider>
  );
}

export function useRightDrawer(): RightDrawerContextValue {
  const ctx = useContext(RightDrawerContext);
  if (!ctx) {
    throw new Error("useRightDrawer must be used inside RightDrawerProvider");
  }
  return ctx;
}

export function useOptionalRightDrawer(): RightDrawerContextValue | null {
  return useContext(RightDrawerContext);
}
