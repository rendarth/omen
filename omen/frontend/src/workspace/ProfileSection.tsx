import type { CampaignDetail, SystemProfile } from "../api";
import { SourcebookLibraryPanel } from "../SourcebookLibraryPanel";
import { useTerms } from "../terminology";

interface SystemProfileSelectProps {
  ariaLabel: string;
  value: string;
  profiles: SystemProfile[];
  onChange: (profileId: string) => void;
  className: string;
}

export function SystemProfileSelect({
  ariaLabel,
  value,
  profiles,
  onChange,
  className,
}: SystemProfileSelectProps) {
  return (
    <select
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={className}
      style={{
        backgroundColor: "var(--bg-elevated)",
        borderColor: "var(--border-subtle)",
        color: "var(--text-primary)",
        borderRadius: "var(--radius-sm)",
      }}
    >
      {profiles.map((profile) => (
        <option key={profile.id} value={profile.id}>
          {profile.name}
        </option>
      ))}
    </select>
  );
}

interface ProfileSectionProps {
  campaign: CampaignDetail;
  activeProfile: SystemProfile | null;
  systemProfiles: SystemProfile[];
  onRequestSwitch: (profileId: string) => void;
}

export function ProfileSection({
  campaign,
  activeProfile,
  systemProfiles,
  onRequestSwitch,
}: ProfileSectionProps) {
  const { rulebooks: rulebooksLabel } = useTerms();
  return (
  <div className="space-y-8">
    <header
      className="border-b pb-4"
      style={{ borderColor: "var(--border-subtle)" }}
    >
      <div
        className="text-xs uppercase tracking-[0.14em]"
        style={{
          color: "var(--text-muted)",
          fontFamily: "var(--font-mono)",
        }}
      >
        Ruleset Identity
      </div>
      <h1
        className="mt-1 text-3xl font-medium"
        style={{ fontFamily: "var(--font-display)" }}
      >
        System Profile & {rulebooksLabel}
      </h1>
    </header>

    <section
      className="border p-5"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-subtle)",
        borderRadius: "var(--radius-md)",
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-medium">
            Active System Profile
          </h2>
          <p
            className="mt-0.5 text-xs"
            style={{ color: "var(--text-secondary)" }}
          >
            {activeProfile?.description ??
              campaign.system_profile}
          </p>
        </div>
        <SystemProfileSelect
          ariaLabel="System Profile"
          value={campaign.system_profile}
          profiles={systemProfiles}
          onChange={onRequestSwitch}
          className="border px-3 py-1.5 text-sm outline-none"
        />
      </div>
    </section>

    <SourcebookLibraryPanel
      key={`${campaign.slug}-${campaign.system_profile}`}
      profileId={campaign.system_profile}
      profileName={activeProfile?.name ?? campaign.system_profile}
      campaignSlug={campaign.slug}
      campaignName={campaign.name}
    />
  </div>
  );
}
