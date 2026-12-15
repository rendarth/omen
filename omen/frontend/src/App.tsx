import { FormEvent, useEffect, useState } from "react";
import {
  CampaignDetail,
  CampaignSummary,
  SystemProfile,
  createCampaign,
  getCampaign,
  listCampaigns,
  listSystemProfiles,
  switchCampaignSystemProfile,
} from "./api";
import { applyTheme, resetTheme } from "./theme";
import { RulebookPanel } from "./RulebookPanel";

export function App() {
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
  const [systemProfiles, setSystemProfiles] = useState<SystemProfile[]>([]);
  const [activeCampaign, setActiveCampaign] = useState<CampaignDetail | null>(
    null
  );
  const [loadingList, setLoadingList] = useState(true);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [pendingProfileId, setPendingProfileId] = useState<string | null>(null);
  const [switchingProfile, setSwitchingProfile] = useState(false);

  async function refreshCampaigns(selectSlug?: string) {
    setLoadingList(true);
    try {
      const items = await listCampaigns();
      setCampaigns(items);
      if (selectSlug) {
        const detail = await getCampaign(selectSlug);
        setActiveCampaign(detail);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load campaigns");
    } finally {
      setLoadingList(false);
    }
  }

  useEffect(() => {
    void refreshCampaigns();
    void listSystemProfiles()
      .then(setSystemProfiles)
      .catch((err) => {
        setError(
          err instanceof Error ? err.message : "Failed to load system profiles"
        );
      });
  }, []);

  const activeProfile = activeCampaign
    ? systemProfiles.find((p) => p.id === activeCampaign.system_profile) ?? null
    : null;

  const pendingProfile = pendingProfileId
    ? systemProfiles.find((p) => p.id === pendingProfileId) ?? null
    : null;

  useEffect(() => {
    if (activeProfile) {
      applyTheme(activeProfile.resolved_theme);
    } else {
      resetTheme();
    }
  }, [activeProfile]);

  async function handleConfirmSwitchProfile() {
    if (!activeCampaign || !pendingProfileId) return;
    setError(null);
    setSwitchingProfile(true);
    try {
      const updated = await switchCampaignSystemProfile(
        activeCampaign.slug,
        pendingProfileId,
        true
      );
      setActiveCampaign(updated);
      setCampaigns((prev) =>
        prev.map((c) =>
          c.slug === updated.slug
            ? { ...c, system_profile: updated.system_profile }
            : c
        )
      );
      setPendingProfileId(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to switch System Profile"
      );
    } finally {
      setSwitchingProfile(false);
    }
  }

  async function handleSelectCampaign(slug: string) {
    setError(null);
    setShowCreateForm(false);
    try {
      const detail = await getCampaign(slug);
      setActiveCampaign(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to open campaign");
    }
  }

  async function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError("Campaign name is required.");
      return;
    }
    setSubmitting(true);
    try {
      const created = await createCampaign({
        name: name.trim(),
        description: description.trim(),
      });
      setName("");
      setDescription("");
      setShowCreateForm(false);
      await refreshCampaigns(created.slug);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to create campaign"
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="flex min-h-screen"
      style={{ backgroundColor: "var(--bg-canvas)", color: "var(--text-primary)" }}
    >
      {/* Sidebar */}
      <aside
        className="flex w-72 shrink-0 flex-col border-r p-4"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-lg font-semibold tracking-wide">OMEN</h1>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              Local-First DM Companion
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setShowCreateForm(true);
            }}
            className="rounded-md px-3 py-1.5 text-xs font-medium transition-colors"
            style={{
              backgroundColor: "var(--accent-primary)",
              color: "#0d0f14",
            }}
          >
            + New
          </button>
        </div>

        <div className="mb-2 text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
          Campaigns
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto">
          {loadingList ? (
            <p className="px-2 py-2 text-sm" style={{ color: "var(--text-muted)" }}>
              Loading campaigns...
            </p>
          ) : campaigns.length === 0 ? (
            <p className="px-2 py-2 text-sm" style={{ color: "var(--text-muted)" }}>
              No campaigns yet.
            </p>
          ) : (
            campaigns.map((campaign) => {
              const isSelected = activeCampaign?.slug === campaign.slug;
              return (
                <button
                  key={campaign.slug}
                  type="button"
                  onClick={() => void handleSelectCampaign(campaign.slug)}
                  className="w-full rounded-md px-3 py-2 text-left transition-colors"
                  style={{
                    backgroundColor: isSelected
                      ? "var(--accent-subtle)"
                      : "transparent",
                    borderLeft: isSelected
                      ? "2px solid var(--accent-primary)"
                      : "2px solid transparent",
                  }}
                >
                  <div className="truncate text-sm font-medium">
                    {campaign.name}
                  </div>
                  <div
                    className="truncate text-xs"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Profile: {campaign.system_profile}
                  </div>
                </button>
              );
            })
          )}
        </nav>
      </aside>

      {/* Main Workspace */}
      <main className="flex-1 overflow-y-auto p-8">
        {error && (
          <div
            className="mb-6 rounded-md border px-4 py-3 text-sm"
            style={{
              borderColor: "var(--danger)",
              backgroundColor: "rgba(239, 68, 68, 0.1)",
              color: "var(--text-primary)",
            }}
          >
            {error}
          </div>
        )}

        {showCreateForm ? (
          <section
            className="mx-auto max-w-xl rounded-lg border p-6"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <h2 className="mb-1 text-xl font-semibold">Create New Campaign</h2>
            <p className="mb-6 text-sm" style={{ color: "var(--text-secondary)" }}>
              Stored as plain Markdown files on disk with a default System Profile.
            </p>

            <form onSubmit={(e) => void handleCreateSubmit(e)} className="space-y-4">
              <div>
                <label
                  htmlFor="campaign-name"
                  className="mb-1 block text-sm font-medium"
                >
                  Campaign Name
                </label>
                <input
                  id="campaign-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Curse of the Sunken Crown"
                  className="w-full rounded-md border px-3 py-2 text-sm outline-none"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    borderColor: "var(--border-subtle)",
                    color: "var(--text-primary)",
                  }}
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="campaign-description"
                  className="mb-1 block text-sm font-medium"
                >
                  Description
                </label>
                <textarea
                  id="campaign-description"
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Premise, tone, or starting hook..."
                  className="w-full rounded-md border px-3 py-2 text-sm outline-none"
                  style={{
                    backgroundColor: "var(--bg-elevated)",
                    borderColor: "var(--border-subtle)",
                    color: "var(--text-primary)",
                  }}
                />
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-md px-4 py-2 text-sm font-medium"
                  style={{
                    backgroundColor: "var(--accent-primary)",
                    color: "#0d0f14",
                    opacity: submitting ? 0.6 : 1,
                  }}
                >
                  {submitting ? "Creating..." : "Create Campaign"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="rounded-md border px-4 py-2 text-sm"
                  style={{
                    borderColor: "var(--border-subtle)",
                    color: "var(--text-secondary)",
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          </section>
        ) : activeCampaign ? (
          <div className="mx-auto max-w-4xl space-y-6">
            <header
              className="flex flex-wrap items-start justify-between gap-4 border-b pb-5"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <div>
                <h2 className="text-2xl font-bold">{activeCampaign.name}</h2>
                <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
                  Slug: {activeCampaign.slug}
                </p>
              </div>
              <div className="flex flex-col items-end gap-1.5">
                <label
                  htmlFor="system-profile-select"
                  className="text-xs font-medium uppercase tracking-wider"
                  style={{ color: "var(--text-muted)" }}
                >
                  System Profile
                </label>
                <select
                  id="system-profile-select"
                  value={activeCampaign.system_profile}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    if (nextId !== activeCampaign.system_profile) {
                      setPendingProfileId(nextId);
                    }
                  }}
                  className="rounded-md border px-3 py-1.5 text-xs font-medium outline-none"
                  style={{
                    backgroundColor: "var(--accent-subtle)",
                    color: "var(--accent-hover)",
                    borderColor: "var(--accent-primary)",
                  }}
                >
                  {systemProfiles.length > 0 ? (
                    systemProfiles.map((profile) => (
                      <option
                        key={profile.id}
                        value={profile.id}
                        style={{
                          backgroundColor: "var(--bg-surface)",
                          color: "var(--text-primary)",
                        }}
                      >
                        {profile.name}
                      </option>
                    ))
                  ) : (
                    <option value={activeCampaign.system_profile}>
                      {activeCampaign.system_profile}
                    </option>
                  )}
                </select>
                {activeProfile && (
                  <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                    {activeProfile.tone}
                  </p>
                )}
              </div>
            </header>

            <section
              className="rounded-lg border p-5"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
                Campaign Overview (campaign.md)
              </h3>
              <pre
                className="whitespace-pre-wrap font-mono text-sm leading-relaxed"
                style={{ color: "var(--text-primary)" }}
              >
                {activeCampaign.markdown}
              </pre>
            </section>

            <div className="grid gap-4 md:grid-cols-3">
              {[
                {
                  title: activeProfile?.terminology.session
                    ? `${activeProfile.terminology.session}s`
                    : "Sessions",
                  path: `${activeCampaign.slug}/sessions/`,
                  desc: "Pre-session prep, live play logs, and recaps.",
                },
                {
                  title: activeProfile?.terminology.npc
                    ? `${activeProfile.terminology.npc}s`
                    : "NPCs",
                  path: `${activeCampaign.slug}/npcs/`,
                  desc: "Voice profiles, relationships, and Spoiler Gate notes.",
                },
                {
                  title: activeProfile?.terminology.plot_thread
                    ? `${activeProfile.terminology.plot_thread}s`
                    : "Plot Threads",
                  path: `${activeCampaign.slug}/plot-threads/`,
                  desc: "Active tensions and possible future developments.",
                },
              ].map((card) => (
                <div
                  key={card.title}
                  className="rounded-lg border p-4"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-subtle)",
                  }}
                >
                  <h4 className="font-semibold">{card.title}</h4>
                  <p className="mt-1 text-xs" style={{ color: "var(--text-secondary)" }}>
                    {card.desc}
                  </p>
                  <p className="mt-3 font-mono text-xs" style={{ color: "var(--text-muted)" }}>
                    {card.path}
                  </p>
                </div>
              ))}
            </div>

            <RulebookPanel
              profileId={activeCampaign.system_profile}
              profileName={activeProfile?.name ?? activeCampaign.system_profile}
            />
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center py-24 text-center">
            <h2 className="text-2xl font-semibold">Welcome to Omen</h2>
            <p className="mt-2 max-w-md text-sm" style={{ color: "var(--text-secondary)" }}>
              Select a Campaign from the sidebar or create a new one to initialize
              its local Markdown workspace.
            </p>
            <button
              type="button"
              onClick={() => setShowCreateForm(true)}
              className="mt-6 rounded-md px-4 py-2 text-sm font-medium"
              style={{
                backgroundColor: "var(--accent-primary)",
                color: "#0d0f14",
              }}
            >
              + Create Your First Campaign
            </button>
          </div>
        )}
      </main>

      {/* Confirmed System Profile Switch Dialog */}
      {activeCampaign && pendingProfile && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="switch-profile-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: "rgba(0, 0, 0, 0.72)" }}
        >
          <div
            className="w-full max-w-md rounded-lg border p-6 shadow-xl"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <h3 id="switch-profile-title" className="text-lg font-semibold">
              Are you sure you want to switch System Profile?
            </h3>
            <p
              className="mt-2 text-sm leading-relaxed"
              style={{ color: "var(--text-secondary)" }}
            >
              You are about to switch{" "}
              <strong style={{ color: "var(--text-primary)" }}>
                {activeCampaign.name}
              </strong>{" "}
              from{" "}
              <strong style={{ color: "var(--text-primary)" }}>
                {activeProfile?.name ?? activeCampaign.system_profile}
              </strong>{" "}
              to{" "}
              <strong style={{ color: "var(--accent-hover)" }}>
                {pendingProfile.name}
              </strong>
              .
            </p>
            <p
              className="mt-3 rounded-md border px-3 py-2 text-xs leading-relaxed"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-secondary)",
              }}
            >
              All existing Campaign Markdown files (Sessions, NPCs, Plot
              Threads) will be preserved untouched. Templates, terminology, and
              UI theming will update going forward.
            </p>
            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={switchingProfile}
                onClick={() => setPendingProfileId(null)}
                className="rounded-md border px-4 py-2 text-sm"
                style={{
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-secondary)",
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={switchingProfile}
                onClick={() => void handleConfirmSwitchProfile()}
                className="rounded-md px-4 py-2 text-sm font-medium"
                style={{
                  backgroundColor: "var(--accent-primary)",
                  color: "#0d0f14",
                  opacity: switchingProfile ? 0.6 : 1,
                }}
              >
                {switchingProfile ? "Switching..." : "Yes, Switch Profile"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
