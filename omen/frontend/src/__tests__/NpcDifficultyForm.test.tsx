import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import * as api from "../api";
import { NpcFields, type NpcForm } from "../entities/EntityForms";
import { useState } from "react";

vi.mock("../api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api")>();
  return {
    ...actual,
    previewNpcDifficulty: vi.fn(),
  };
});

function TestHarness({ initial }: { initial?: Partial<NpcForm> }) {
  const [form, setForm] = useState<NpcForm>({
    name: "Lord Vane",
    role: "Magistrate",
    visibility: "public",
    voiceProvider: "local",
    voiceId: "",
    relationships: "",
    publicKnowledge: "",
    dmOnly: "",
    disposition: "",
    resistance: "",
    socialStats: {},
    roleplayPosture: "",
    ...initial,
  });

  const setField = <K extends keyof NpcForm>(key: K, value: NpcForm[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <div>
      <NpcFields
        form={form}
        setField={setField}
        ctx={{ campaignSlug: "social-intrigue", voiceProviders: ["local"] }}
      />
      <pre data-testid="form-state">{JSON.stringify(form)}</pre>
    </div>
  );
}

describe("NpcFields social difficulty tuning controls", () => {
  it("computes DM-only social stats and roleplay posture when disposition and resistance are selected", async () => {
    vi.mocked(api.previewNpcDifficulty).mockResolvedValue({
      disposition: "hostile",
      resistance: "high",
      dc: 18,
      social_stats: { persuasion_dc: 18, intimidation_dc: 20 },
      roleplay_posture: "Suspicious, adversarial, and deeply entrenched.",
    });

    render(<TestHarness />);

    fireEvent.change(screen.getByLabelText(/Disposition/i), {
      target: { value: "hostile" },
    });
    fireEvent.change(screen.getByLabelText(/Resistance/i), {
      target: { value: "high" },
    });

    await waitFor(() => {
      expect(api.previewNpcDifficulty).toHaveBeenCalledWith("social-intrigue", {
        disposition: "hostile",
        resistance: "high",
        social_stats: {},
      });
    });

    expect(screen.getByText(/DM-only stats/i)).toBeInTheDocument();
    expect(
      screen.getByDisplayValue("Suspicious, adversarial, and deeply entrenched.")
    ).toBeInTheDocument();

    const persuasionInput = screen.getByLabelText(/persuasion_dc/i) as HTMLInputElement;
    expect(persuasionInput.value).toBe("18");

    // Manual DM override
    fireEvent.change(persuasionInput, { target: { value: "23" } });
    const state = JSON.parse(screen.getByTestId("form-state").textContent || "{}");
    expect(state.socialStats.persuasion_dc).toBe(23);
  });
});
