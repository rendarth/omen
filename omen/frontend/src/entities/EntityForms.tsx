import { useTerms } from "../terminology";
import {
  DMOnlyField,
  SelectField,
  TextAreaField,
  TextField,
  VisibilityField,
} from "./ui";
import type { FormProps } from "./types";

const PLOT_STATUSES = ["active", "dormant", "resolved"];

export interface SessionForm {
  title: string;
  number: string;
  visibility: string;
  prep: string;
  playLog: string;
  recap: string;
  dmOnly: string;
}

export interface NpcForm {
  name: string;
  role: string;
  visibility: string;
  voiceProvider: string;
  voiceId: string;
  relationships: string;
  publicKnowledge: string;
  dmOnly: string;
}

export interface ThreadForm {
  title: string;
  status: string;
  visibility: string;
  whatHappened: string;
  activeTensions: string;
  whatMightHappen: string;
  dmOnly: string;
}

export function SessionFields({ form, setField }: FormProps<SessionForm>) {
  const terms = useTerms();
  const label = terms.session;
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-[1fr_100px_130px]">
        <TextField
          id="session-title"
          label="Title"
          required
          value={form.title}
          onChange={(v) => setField("title", v)}
          placeholder={`${label} 1: The Flooded Gate`}
        />
        <TextField
          id="session-number"
          label="Number"
          type="number"
          min={0}
          value={form.number}
          onChange={(v) => setField("number", v)}
        />
        <VisibilityField
          id="session-visibility"
          value={form.visibility}
          onChange={(v) => setField("visibility", v)}
        />
      </div>
      <TextAreaField
        id="session-prep"
        label={`Pre-${label} Prep`}
        value={form.prep}
        onChange={(v) => setField("prep", v)}
      />
      <TextAreaField
        id="session-play-log"
        label="Live Play Log / Transcript"
        value={form.playLog}
        onChange={(v) => setField("playLog", v)}
      />
      <TextAreaField
        id="session-recap"
        label={`Post-${label} Recap`}
        value={form.recap}
        onChange={(v) => setField("recap", v)}
      />
      <DMOnlyField
        id="session-dm-only"
        value={form.dmOnly}
        onChange={(v) => setField("dmOnly", v)}
        placeholder="Hidden secrets, unrevealed twists..."
      />
    </>
  );
}

export function NpcFields({ form, setField, ctx }: FormProps<NpcForm>) {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_130px]">
        <TextField
          id="npc-name"
          label="Name"
          required
          value={form.name}
          onChange={(v) => setField("name", v)}
          placeholder="Mira the Ferryman"
        />
        <TextField
          id="npc-role"
          label="Role / Title"
          value={form.role}
          onChange={(v) => setField("role", v)}
          placeholder="River Guide"
        />
        <VisibilityField
          id="npc-visibility"
          value={form.visibility}
          onChange={(v) => setField("visibility", v)}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField
          id="npc-voice-provider"
          label="TTS Provider"
          value={form.voiceProvider}
          options={ctx.voiceProviders}
          onChange={(v) => setField("voiceProvider", v)}
        />
        <TextField
          id="npc-voice-id"
          label="Voice Identifier"
          mono
          value={form.voiceId}
          onChange={(v) => setField("voiceId", v)}
          placeholder="e.g. af_heart or elevenlabs voice ID"
        />
      </div>
      <TextAreaField
        id="npc-relationships"
        label="Relationships (one per line)"
        value={form.relationships}
        onChange={(v) => setField("relationships", v)}
        placeholder="Owes a debt to Captain Vane"
      />
      <TextAreaField
        id="npc-public-knowledge"
        label="Public Knowledge"
        value={form.publicKnowledge}
        onChange={(v) => setField("publicKnowledge", v)}
      />
      <DMOnlyField
        id="npc-dm-only"
        value={form.dmOnly}
        onChange={(v) => setField("dmOnly", v)}
        placeholder="Hidden allegiance, secrets never revealed to players..."
      />
    </>
  );
}

export function ThreadFields({ form, setField }: FormProps<ThreadForm>) {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-[1fr_140px_130px]">
        <TextField
          id="thread-title"
          label="Title"
          required
          value={form.title}
          onChange={(v) => setField("title", v)}
          placeholder="The Sunken Crown"
        />
        <SelectField
          id="thread-status"
          label="Status"
          value={form.status}
          options={PLOT_STATUSES}
          onChange={(v) => setField("status", v)}
        />
        <VisibilityField
          id="thread-visibility"
          value={form.visibility}
          onChange={(v) => setField("visibility", v)}
        />
      </div>
      <TextAreaField
        id="thread-what-happened"
        label="What Happened"
        value={form.whatHappened}
        onChange={(v) => setField("whatHappened", v)}
      />
      <TextAreaField
        id="thread-tensions"
        label="Active Tensions"
        value={form.activeTensions}
        onChange={(v) => setField("activeTensions", v)}
      />
      <TextAreaField
        id="thread-might-happen"
        label="What Might Happen"
        value={form.whatMightHappen}
        onChange={(v) => setField("whatMightHappen", v)}
      />
      <DMOnlyField
        id="thread-dm-only"
        value={form.dmOnly}
        onChange={(v) => setField("dmOnly", v)}
        placeholder="Hidden mastermind, secret clocks..."
      />
    </>
  );
}
