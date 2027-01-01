export interface AdventureBeat {
  title: string;
  status: string;
  section_reference?: string | null;
}

export interface AdventureRailWrite {
  title: string;
  rail_state: "on-rail" | "tangent" | "re-converging";
  beats: AdventureBeat[];
  section_references: string[];
}

export interface AdventureRailSnapshot {
  title: string;
  beats: AdventureBeat[];
  section_references: string[];
}

export interface AdventureRailDetail {
  slug: string;
  title: string;
  rail_state: string;
  beats: AdventureBeat[];
  section_references: string[];
  pre_tangent_snapshot?: AdventureRailSnapshot | null;
  visibility: string;
  created_at: string;
  updated_at: string;
  markdown: string;
}

export interface OffScriptDetection {
  off_script: boolean;
  reason: string;
  diverged_beats: string[];
}

export interface AdventureRailExtractRequest {
  rulebook_ids: string[];
  model?: string | null;
  agent_id?: string | null;
  instructions?: string | null;
}
