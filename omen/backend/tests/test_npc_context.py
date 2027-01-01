import pytest
from pydantic import BaseModel

from omen.models import CampaignDetail, NPCDetail, PlotThreadDetail, SessionDetail, SystemProfile
from omen.npc_context import (
    NPC_VISIBLE_FIELDS,
    EntityKind,
    SpoilerGateError,
    build_npc_dialogue_messages,
    npc_view,
)

MODELS: dict[EntityKind, type[BaseModel]] = {
    "campaign": CampaignDetail,
    "npc": NPCDetail,
    "session": SessionDetail,
    "plot_thread": PlotThreadDetail,
}


def _sentinel_entity(kind: EntityKind, visibility: str = "public") -> BaseModel:
    model = MODELS[kind]
    values: dict[str, object] = {}
    for name, info in model.model_fields.items():
        if name == "visibility":
            values[name] = visibility
        elif info.annotation == list[str]:
            values[name] = [f"SENTINEL-{name}"]
        else:
            values[name] = f"SENTINEL-{name}"
    return model.model_construct(**values)


@pytest.mark.parametrize("kind", list(MODELS))
def test_view_contains_only_allow_listed_fields(kind: EntityKind) -> None:
    view = npc_view(kind, _sentinel_entity(kind), "mira")
    assert view is not None
    assert set(view) == set(NPC_VISIBLE_FIELDS[kind])
    rendered = repr(view)
    hidden = set(MODELS[kind].model_fields) - set(NPC_VISIBLE_FIELDS[kind])
    for name in hidden:
        assert f"SENTINEL-{name}" not in rendered


@pytest.mark.parametrize("kind", ["npc", "session", "plot_thread"])
@pytest.mark.parametrize("tag", ["dm-only", "npc:vex", "Secret"])
def test_entity_hidden_by_tag_has_no_view(kind: EntityKind, tag: str) -> None:
    assert npc_view(kind, _sentinel_entity(kind, tag), "mira") is None


def test_entity_scoped_to_speaker_is_visible() -> None:
    assert npc_view("session", _sentinel_entity("session", "npc:mira"), "mira") is not None


def test_prompt_never_contains_dm_only_or_hidden_entities() -> None:
    campaign = CampaignDetail.model_construct(
        slug="c",
        name="Crown",
        description="Desc :::dm-only\nCAMPAIGN-SECRET\n:::",
        markdown="",
    )
    profile = SystemProfile.model_construct(name="Gritty", tone="dark")
    mira = NPCDetail.model_construct(
        slug="mira",
        name="Mira",
        role="Ferryman",
        relationships=["Vex"],
        visibility="public",
        public_knowledge="Rows boats.",
        dm_only_notes="NPC-DM-SECRET",
        markdown="",
    )
    hidden_npc = NPCDetail.model_construct(
        slug="vex",
        name="Vex",
        role="Spy",
        relationships=[],
        visibility="Secret",
        public_knowledge="HIDDEN-NPC",
        dm_only_notes="",
        markdown="",
    )
    session = SessionDetail.model_construct(
        slug="s",
        title="Night",
        visibility="public",
        recap="Recap.",
        play_log="",
        prep="PREP-SECRET",
        dm_only_notes="SESSION-DM-SECRET",
        markdown="",
    )
    messages = build_npc_dialogue_messages(
        campaign=campaign,
        profile=profile,
        speaking_npc=mira,
        sessions=[session],
        plot_threads=[],
        other_npcs=[hidden_npc],
        prompt="Hello",
    )
    system = messages[0]["content"]
    for secret in (
        "CAMPAIGN-SECRET",
        "NPC-DM-SECRET",
        "HIDDEN-NPC",
        "PREP-SECRET",
        "SESSION-DM-SECRET",
    ):
        assert secret not in system
    assert "Rows boats." in system
    assert "Night: Recap." in system
    assert messages[-1] == {"role": "user", "content": "Hello"}


def _dialogue_messages_for_speaker(
    visibility: str, *, dm_only_notes: str = ""
) -> list[dict[str, str]]:
    campaign = CampaignDetail.model_construct(slug="c", name="Crown", description="", markdown="")
    profile = SystemProfile.model_construct(name="Gritty", tone="dark")
    mira = NPCDetail.model_construct(
        slug="mira",
        name="Mira",
        role="Ferryman",
        relationships=[],
        visibility=visibility,
        public_knowledge="Rows boats.",
        dm_only_notes=dm_only_notes,
        markdown="",
    )
    return build_npc_dialogue_messages(
        campaign=campaign,
        profile=profile,
        speaking_npc=mira,
        sessions=[],
        plot_threads=[],
        other_npcs=[],
        prompt="Hello",
    )


@pytest.mark.parametrize("visibility", ["dm-only", "npc:vex", "Secret", "npc:"])
def test_hidden_speaking_npc_raises_spoiler_gate_error(visibility: str) -> None:
    with pytest.raises(SpoilerGateError, match="Spoiler Gate"):
        _dialogue_messages_for_speaker(visibility)


def test_self_scoped_speaking_npc_builds_dialogue_messages() -> None:
    messages = _dialogue_messages_for_speaker("npc:mira", dm_only_notes="SECRET")
    assert "Mira" in messages[0]["content"]
    assert "SECRET" not in messages[0]["content"]


def test_dialogue_injects_roleplay_posture_and_strips_raw_social_stats() -> None:
    campaign = CampaignDetail.model_construct(slug="c", name="Crown", description="", markdown="")
    profile = SystemProfile.model_construct(name="D&D 5e", tone="heroic")
    vane = NPCDetail.model_construct(
        slug="lord-vane",
        name="Lord Vane",
        role="Magistrate",
        relationships=[],
        visibility="public",
        public_knowledge="Presides over the harbor court.",
        dm_only_notes="Takes bribes.",
        disposition="hostile",
        resistance="high",
        social_stats={"persuasion_dc": 19, "intimidation_dc": 21, "insight": 16},
        roleplay_posture=(
            "Suspicious and entrenched; demands concrete leverage.\n"
            ":::dm-only\nDC 19 persuasion\n:::"
        ),
        markdown="",
    )
    other = NPCDetail.model_construct(
        slug="bren",
        name="Bren",
        role="Clerk",
        relationships=[],
        visibility="public",
        public_knowledge="Keeps the ledger.",
        dm_only_notes="",
        disposition="friendly",
        resistance="low",
        social_stats={"persuasion_dc": 8},
        roleplay_posture="Easily flattered and eager to please.",
        markdown="",
    )

    view = npc_view("npc", vane, "lord-vane")
    assert view is not None
    assert "social_stats" not in view
    assert "disposition" not in view
    assert "resistance" not in view

    messages = build_npc_dialogue_messages(
        campaign=campaign,
        profile=profile,
        speaking_npc=vane,
        sessions=[],
        plot_threads=[],
        other_npcs=[other],
        prompt="Will you release the ship?",
    )
    system = messages[0]["content"]
    assert "Suspicious and entrenched; demands concrete leverage." in system
    for forbidden in (
        "persuasion_dc",
        "intimidation_dc",
        "DC 19",
        "19",
        "21",
        "16",
        "Easily flattered",
    ):
        assert forbidden not in system
