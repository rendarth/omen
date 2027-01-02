from dataclasses import dataclass, field
from typing import Literal

from omen.models import (
    BestiaryEntryTemplate,
    EncounterBalanceConfig,
    EncounterDifficultyTier,
    RollTableDefinition,
    RollTableEntry,
    SocialDifficultyRule,
    StatFieldSchema,
)


@dataclass(frozen=True)
class ProfileMechanics:
    stat_schema: list[StatFieldSchema] = field(default_factory=list)
    roll_tables: list[RollTableDefinition] = field(default_factory=list)
    social_difficulty: list[SocialDifficultyRule] = field(default_factory=list)
    encounter_balance: EncounterBalanceConfig | None = None
    starter_bestiary: list[BestiaryEntryTemplate] = field(default_factory=list)


def _stat(
    key: str,
    label: str,
    field_type: Literal["integer", "modifier", "string", "dice", "boolean"] = "integer",
    category: Literal["ability", "combat", "resource", "info"] = "ability",
    default: int | str | bool | None = None,
    roll_expression: str | None = None,
    min_value: int | None = None,
    max_value: int | None = None,
) -> StatFieldSchema:
    return StatFieldSchema(
        key=key,
        label=label,
        field_type=field_type,
        category=category,
        default=default,
        roll_expression=roll_expression,
        min_value=min_value,
        max_value=max_value,
    )


def _table(
    table_id: str,
    name: str,
    category: Literal["pc_gen", "npc_gen", "status", "outcome", "misc"],
    dice: str,
    rows: list[tuple[int, int, str, str | None]],
) -> RollTableDefinition:
    return RollTableDefinition(
        id=table_id,
        name=name,
        category=category,
        dice=dice,
        entries=[
            RollTableEntry(min_roll=lo, max_roll=hi, result=res, effect=eff)
            for lo, hi, res, eff in rows
        ],
    )


def _balance(
    party_metric: str,
    threat_metric: str,
    tiers: dict[str, tuple[str, float, str]],
) -> EncounterBalanceConfig:
    return EncounterBalanceConfig(
        party_power_metric=party_metric,
        creature_threat_metric=threat_metric,
        tiers={
            k: EncounterDifficultyTier(label=lbl, multiplier=mult, notes=notes)
            for k, (lbl, mult, notes) in tiers.items()
        },
    )


def _default_social_difficulty(
    *, base_dc: int, dc_step: int, stat_key: str
) -> list[SocialDifficultyRule]:
    dispositions = [
        (
            "friendly",
            -dc_step,
            "Warm, cooperative, and inclined to give the party the benefit of the doubt.",
        ),
        ("neutral", 0, "Cautious, pragmatic, and weighing self-interest before committing."),
        ("hostile", dc_step, "Suspicious, adversarial, and quick to reject or leverage demands."),
    ]
    resistances = [
        ("low", -dc_step, "Easily swayed by reasonable arguments, flattery, or modest incentives."),
        ("moderate", 0, "Requires concrete leverage, credible proof, or a fair exchange to budge."),
        (
            "high",
            dc_step,
            "Deeply entrenched; yields only to overwhelming leverage or exceptional persuasion.",
        ),
    ]
    return [
        SocialDifficultyRule(
            disposition=disp,
            resistance=res,
            dc=max(2, base_dc + d_mod + r_mod),
            stat_modifiers={stat_key: max(2, base_dc + d_mod + r_mod)},
            roleplay_posture=f"{d_prompt} {r_prompt}",
        )
        for disp, d_mod, d_prompt in dispositions
        for res, r_mod, r_prompt in resistances
    ]


def _generic_mechanics() -> ProfileMechanics:
    return ProfileMechanics(
        stat_schema=[
            _stat("body", "Body", default=10, roll_expression="3d6"),
            _stat("mind", "Mind", default=10, roll_expression="3d6"),
            _stat("spirit", "Spirit", default=10, roll_expression="3d6"),
            _stat(
                "hp_max",
                "Max HP",
                category="combat",
                default=10,
                roll_expression="2d6+4",
                min_value=1,
            ),
            _stat("defense", "Defense", category="combat", default=10),
        ],
        roll_tables=[
            _table(
                "reaction",
                "NPC Reaction",
                "outcome",
                "2d6",
                [
                    (2, 3, "Hostile", "Attacks or actively sabotages."),
                    (4, 6, "Unfriendly", "Wary, dismissive, or demanding."),
                    (7, 8, "Neutral", "Uncertain; open to persuasion."),
                    (9, 10, "Friendly", "Cooperative and forthcoming."),
                    (11, 12, "Helpful", "Enthusiastic ally; offers aid."),
                ],
            ),
            _table(
                "npc_trait",
                "Ad-Hoc NPC Trait",
                "npc_gen",
                "1d6",
                [
                    (1, 1, "Nervous and observant", None),
                    (2, 2, "Boastful and impatient", None),
                    (3, 3, "Soft-spoken and calculating", None),
                    (4, 4, "Weary but fiercely loyal", None),
                    (5, 5, "Suspicious of outsiders", None),
                    (6, 6, "Charming with a hidden agenda", None),
                ],
            ),
        ],
        social_difficulty=_default_social_difficulty(base_dc=12, dc_step=2, stat_key="social_dc"),
        encounter_balance=_balance(
            "pc_count",
            "threat_rating",
            {
                "easy": ("Easy", 0.75, "Quick skirmish with low resource drain."),
                "medium": ("Medium", 1.0, "Standard tactical challenge."),
                "hard": ("Hard", 1.5, "Dangerous fight requiring coordination."),
                "deadly": ("Deadly", 2.0, "High risk of defeat or retreat."),
            },
        ),
        starter_bestiary=[
            BestiaryEntryTemplate(
                id="raider",
                name="Raider",
                role="Skirmisher",
                threat_value=1.0,
                max_hp=8,
                hp_dice="2d6",
                defense=11,
                attacks=["Blade (+2, 1d6)"],
                stats={"body": 11, "mind": 9, "spirit": 9},
                notes="Opportunistic fighter who flees if outnumbered.",
            ),
            BestiaryEntryTemplate(
                id="brute",
                name="Armored Brute",
                role="Bruiser",
                threat_value=2.0,
                max_hp=18,
                hp_dice="3d8+4",
                defense=14,
                attacks=["Heavy Club (+4, 1d8+2)"],
                stats={"body": 15, "mind": 8, "spirit": 10},
                notes="Holds the front line and absorbs punishment.",
            ),
        ],
    )


def _dnd5e_mechanics() -> ProfileMechanics:
    abilities = [
        ("str", "Strength"),
        ("dex", "Dexterity"),
        ("con", "Constitution"),
        ("int", "Intelligence"),
        ("wis", "Wisdom"),
        ("cha", "Charisma"),
    ]
    return ProfileMechanics(
        stat_schema=[
            *[
                _stat(k, lbl, default=10, roll_expression="4d6dl1", min_value=1, max_value=30)
                for k, lbl in abilities
            ],
            _stat("level", "Level", category="info", default=1, min_value=1, max_value=20),
            _stat(
                "hp_max",
                "Max HP",
                category="combat",
                default=10,
                roll_expression="1d8+2",
                min_value=1,
            ),
            _stat("ac", "Armor Class", category="combat", default=12, min_value=1),
            _stat(
                "proficiency_bonus",
                "Proficiency Bonus",
                field_type="modifier",
                category="combat",
                default=2,
            ),
        ],
        roll_tables=[
            _table(
                "reaction",
                "NPC Attitude & Reaction",
                "outcome",
                "2d6",
                [
                    (2, 3, "Hostile", "Opposes the party; may call guards or attack."),
                    (
                        4,
                        6,
                        "Indifferent (Guarded)",
                        "Skeptical; persuasion checks at disadvantage.",
                    ),
                    (7, 9, "Indifferent", "Neutral; open to fair deals."),
                    (10, 12, "Friendly", "Willing to assist within reason."),
                ],
            ),
            _table(
                "morale",
                "Enemy Morale Check",
                "status",
                "1d20",
                [
                    (1, 9, "Routed", "Flees or surrenders immediately."),
                    (10, 14, "Shaken", "Falls back to defensive posture."),
                    (15, 20, "Steadfast", "Holds the line and presses the attack."),
                ],
            ),
        ],
        social_difficulty=_default_social_difficulty(
            base_dc=14, dc_step=3, stat_key="persuasion_dc"
        ),
        encounter_balance=_balance(
            "level_sum",
            "xp",
            {
                "easy": ("Easy", 25.0, "Low-risk encounter (25 XP per party level)."),
                "medium": ("Medium", 50.0, "Standard encounter (50 XP per party level)."),
                "hard": ("Hard", 75.0, "Taxing encounter (75 XP per party level)."),
                "deadly": ("Deadly", 100.0, "Lethal threat (100 XP per party level)."),
            },
        ),
        starter_bestiary=[
            BestiaryEntryTemplate(
                id="goblin",
                name="Goblin",
                role="Skirmisher",
                threat_value=50.0,
                max_hp=7,
                hp_dice="2d6",
                defense=15,
                attacks=["Scimitar (+4, 1d6+2)", "Shortbow (+4, 1d6+2)"],
                stats={"cr": "1/4", "str": 8, "dex": 14, "con": 10, "int": 10, "wis": 8, "cha": 8},
                notes="Nimble Escape: can Disengage or Hide as a bonus action.",
            ),
            BestiaryEntryTemplate(
                id="skeleton",
                name="Skeleton",
                role="Undead",
                threat_value=50.0,
                max_hp=13,
                hp_dice="2d8+4",
                defense=13,
                attacks=["Shortsword (+4, 1d6+2)", "Shortbow (+4, 1d6+2)"],
                stats={"cr": "1/4", "str": 10, "dex": 14, "con": 15, "int": 6, "wis": 8, "cha": 5},
                notes="Vulnerable to bludgeoning; immune to poison and exhaustion.",
            ),
            BestiaryEntryTemplate(
                id="ogre",
                name="Ogre",
                role="Brute",
                threat_value=450.0,
                max_hp=59,
                hp_dice="7d10+21",
                defense=11,
                attacks=["Greatclub (+6, 2d8+4)", "Javelin (+6, 2d6+4)"],
                stats={"cr": "2", "str": 19, "dex": 8, "con": 16, "int": 5, "wis": 7, "cha": 7},
                notes="Heavy hitter suited for boss or hard-tier encounters.",
            ),
        ],
    )


def _borg_stat_schema(
    abilities: list[tuple[str, str]],
    *,
    default_hp: int,
    resource_key: str,
    resource_label: str,
    armor_label: str,
) -> list[StatFieldSchema]:
    return [
        *[
            _stat(
                k,
                lbl,
                field_type="modifier",
                default=0,
                roll_expression="3d6",
                min_value=-3,
                max_value=6,
            )
            for k, lbl in abilities
        ],
        _stat(
            "hp_max",
            "HP",
            category="combat",
            default=default_hp,
            roll_expression="1d8",
            min_value=1,
        ),
        _stat(
            resource_key,
            resource_label,
            category="resource",
            default=2,
            roll_expression="1d2",
            min_value=0,
        ),
        _stat(
            "armor_tier", armor_label, field_type="string", category="combat", default="None (0)"
        ),
    ]


def _mork_borg_mechanics() -> ProfileMechanics:
    abilities = [
        ("agility", "Agility"),
        ("presence", "Presence"),
        ("strength", "Strength"),
        ("toughness", "Toughness"),
    ]
    return ProfileMechanics(
        stat_schema=_borg_stat_schema(
            abilities,
            default_hp=4,
            resource_key="omens",
            resource_label="Omens",
            armor_label="Armor Tier",
        ),
        roll_tables=[
            _table(
                "reaction",
                "Creature Reaction",
                "outcome",
                "2d6",
                [
                    (2, 3, "Kill!", "Attacks immediately with feral fury."),
                    (4, 6, "Angered", "Threatens, demands tribute, or prepares to strike."),
                    (7, 8, "Indifferent", "Ignores the wretches unless provoked."),
                    (9, 10, "Almost Friendly", "Willing to barter or share bleak rumors."),
                    (11, 12, "Helpful", "Offers shelter, silver, or passage."),
                ],
            ),
            _table(
                "morale",
                "Morale Break",
                "status",
                "2d6",
                [
                    (2, 7, "Holds", "Continues fighting."),
                    (8, 12, "Flees or Surrenders", "Roll d6: 1-3 flees, 4-6 surrenders."),
                ],
            ),
        ],
        social_difficulty=_default_social_difficulty(base_dc=12, dc_step=2, stat_key="presence_dr"),
        encounter_balance=_balance(
            "pc_count",
            "hp",
            {
                "easy": ("Bleak", 4.0, "Desperate scavengers (4 enemy HP per PC)."),
                "medium": ("Grim", 7.0, "Bloody clash (7 enemy HP per PC)."),
                "hard": ("Brutal", 11.0, "High chance of broken bones (11 enemy HP per PC)."),
                "deadly": ("Doomed", 16.0, "Certain death without cunning (16 enemy HP per PC)."),
            },
        ),
        starter_bestiary=[
            BestiaryEntryTemplate(
                id="goblin-cursed",
                name="Cursed Goblin",
                role="Skirmisher",
                threat_value=6.0,
                max_hp=6,
                hp_dice="1d8+2",
                defense="None (0)",
                attacks=["Rusty Knife (1d4)", "Curse Bite (infects with goblin curse)"],
                stats={"morale": 7},
                notes="Quick, vicious, and carries a lingering curse.",
            ),
            BestiaryEntryTemplate(
                id="blood-drenched-skeleton",
                name="Blood-Drenched Skeleton",
                role="Undead",
                threat_value=7.0,
                max_hp=7,
                hp_dice="1d8+3",
                defense="-d2 Rags",
                attacks=["Bony Claws (1d4)", "Rusted Sword (1d6)"],
                stats={"morale": 8},
                notes="Rises from shallow graves across the Dying Lands.",
            ),
        ],
    )


def _cy_borg_mechanics() -> ProfileMechanics:
    abilities = [
        ("agility", "Agility"),
        ("knowledge", "Knowledge"),
        ("presence", "Presence"),
        ("strength", "Strength"),
        ("toughness", "Toughness"),
    ]
    return ProfileMechanics(
        stat_schema=_borg_stat_schema(
            abilities,
            default_hp=6,
            resource_key="glitches",
            resource_label="Glitches",
            armor_label="Armor",
        ),
        roll_tables=[
            _table(
                "reaction",
                "Street Contact Reaction",
                "outcome",
                "2d6",
                [
                    (2, 3, "Burn on Sight", "Draws iron or pings CorpSec immediately."),
                    (4, 6, "Hostile", "Demands creds or tells the crew to bounce."),
                    (7, 8, "Cold Business", "All creds, no favors."),
                    (9, 10, "Receptive", "Open to a deal or info trade."),
                    (11, 12, "Solid", "Backs the crew and shares a live lead."),
                ],
            ),
            _table(
                "morale",
                "SecOps Morale",
                "status",
                "2d6",
                [
                    (2, 7, "Holds Position", "Keeps firing and calls backup."),
                    (8, 12, "Breaks", "Pops smoke and retreats to cover."),
                ],
            ),
        ],
        social_difficulty=_default_social_difficulty(base_dc=12, dc_step=2, stat_key="presence_dr"),
        encounter_balance=_balance(
            "pc_count",
            "hp",
            {
                "easy": ("Street Heat", 5.0, "Local gangers or rent-a-cops."),
                "medium": ("Hot Run", 8.0, "Armed corp security detail."),
                "hard": ("Black Ops", 12.0, "Augmented strike team."),
                "deadly": ("Flatline", 18.0, "Heavy chrome and tactical drones."),
            },
        ),
        starter_bestiary=[
            BestiaryEntryTemplate(
                id="corp-sec-trooper",
                name="CorpSec Trooper",
                role="Ranged",
                threat_value=8.0,
                max_hp=8,
                hp_dice="1d8+4",
                defense="-d2 Tactical Vest",
                attacks=["SMG (1d6a)", "Stun Baton (1d4)"],
                stats={"morale": 8},
                notes="Standard corporate perimeter guard with commlink.",
            ),
            BestiaryEntryTemplate(
                id="chrome-ganger",
                name="Chrome Ganger",
                role="Skirmisher",
                threat_value=6.0,
                max_hp=6,
                hp_dice="1d6+3",
                defense="-d2 Synth-Leather",
                attacks=["Machete (1d6)", "9mm Pistol (1d6)"],
                stats={"morale": 7},
                notes="Territorial street punk with cheap cyberware.",
            ),
        ],
    )


BUILTIN_PROFILE_MECHANICS: dict[str, ProfileMechanics] = {
    "generic": _generic_mechanics(),
    "dnd5e": _dnd5e_mechanics(),
    "mork-borg": _mork_borg_mechanics(),
    "cy-borg": _cy_borg_mechanics(),
}
