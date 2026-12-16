import base64
import json
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path

from fastapi.testclient import TestClient

from omen.llm import LLMMessage
from omen.main import create_app
from omen.tts import AudioChunk, TTSProviderRegistry


class FakeLLMProvider:
    def __init__(self, tokens: list[str]) -> None:
        self.tokens = tokens

    def complete(
        self,
        model: str,
        messages: list[LLMMessage],
        *,
        api_base: str | None = None,
        temperature: float = 0.7,
    ) -> str:
        return "".join(self.tokens)

    def stream(
        self,
        model: str,
        messages: list[LLMMessage],
        *,
        api_base: str | None = None,
        temperature: float = 0.7,
    ) -> Iterator[str]:
        yield from self.tokens


@dataclass
class RecordedTTSCall:
    text: str
    voice_id: str


class FakeTTSProvider:
    def __init__(self, label: str, media_type: str = "audio/wav") -> None:
        self.label = label
        self.media_type = media_type
        self.calls: list[RecordedTTSCall] = []

    def synthesize(self, text: str, *, voice_id: str = "") -> AudioChunk:
        self.calls.append(RecordedTTSCall(text=text, voice_id=voice_id))
        payload = f"{self.label}:{voice_id}:{text}".encode("utf-8")
        return AudioChunk(audio=payload, media_type=self.media_type)


def _parse_sse_events(body: str) -> list[dict[str, object]]:
    events: list[dict[str, object]] = []
    for block in body.split("\n\n"):
        for line in block.splitlines():
            if line.startswith("data: "):
                events.append(json.loads(line[6:]))
    return events


def _seed_campaign_and_npc(
    client: TestClient,
    *,
    name: str = "Watch Captain",
    provider: str = "local",
    voice_id: str = "af_bella",
) -> tuple[str, str]:
    campaign = client.post(
        "/api/campaigns",
        json={"name": "Ironhaven", "system_profile": "dnd5e"},
    )
    assert campaign.status_code == 201
    slug = campaign.json()["slug"]

    npc = client.post(
        f"/api/campaigns/{slug}/npcs",
        json={
            "name": name,
            "role": "Gatekeeper",
            "voice": {"provider": provider, "voice_id": voice_id},
        },
    )
    assert npc.status_code == 201
    return slug, npc.json()["slug"]


def test_dialogue_streams_sentence_chunked_audio_immediately_in_order(
    tmp_path: Path,
) -> None:
    fake_llm = FakeLLMProvider(
        tokens=[
            "Halt",
            ", ",
            "Dr. ",
            "Vane",
            "! ",
            "The ",
            "gate ",
            "is ",
            "sealed",
            ". ",
            "Turn ",
            "back",
            " now.",
        ]
    )
    local_tts = FakeTTSProvider("local")
    registry = TTSProviderRegistry(providers={"local": local_tts})
    client = TestClient(
        create_app(
            workspace_dir=tmp_path / "workspace",
            llm_provider=fake_llm,
            tts_provider=registry,
        )
    )
    slug, npc_slug = _seed_campaign_and_npc(
        client, provider="local", voice_id="af_bella"
    )

    res = client.post(
        f"/api/campaigns/{slug}/npcs/{npc_slug}/dialogue",
        json={"prompt": "Open the gate.", "stream_audio": True},
    )
    assert res.status_code == 200
    events = _parse_sse_events(res.text)

    audio_events = [e["audio"] for e in events if "audio" in e]
    assert len(audio_events) == 3
    assert [a["seq"] for a in audio_events] == [0, 1, 2]
    assert [a["text"] for a in audio_events] == [
        "Halt, Dr. Vane!",
        "The gate is sealed.",
        "Turn back now.",
    ]
    assert all(a["media_type"] == "audio/wav" for a in audio_events)
    assert all(a["provider"] == "local" for a in audio_events)
    assert all(a["voice_id"] == "af_bella" for a in audio_events)
    assert (
        base64.b64decode(audio_events[0]["data_base64"]).decode("utf-8")
        == "local:af_bella:Halt, Dr. Vane!"
    )

    # First audio chunk must be emitted before tokens from the second sentence arrive
    first_audio_idx = next(i for i, e in enumerate(events) if "audio" in e)
    second_sentence_token_idx = next(
        i for i, e in enumerate(events) if e.get("token") == "The "
    )
    assert first_audio_idx < second_sentence_token_idx

    # Text tokens and done event remain intact
    full_text = "".join(str(e["token"]) for e in events if "token" in e)
    assert full_text == "Halt, Dr. Vane! The gate is sealed. Turn back now."
    assert events[-1].get("done") is True


def test_per_npc_voice_provider_routing_and_voice_id(tmp_path: Path) -> None:
    fake_llm = FakeLLMProvider(tokens=["Beware ", "the ", "fog."])
    local_tts = FakeTTSProvider("local", media_type="audio/wav")
    openai_tts = FakeTTSProvider("openai", media_type="audio/mpeg")
    eleven_tts = FakeTTSProvider("elevenlabs", media_type="audio/mpeg")
    registry = TTSProviderRegistry(
        providers={
            "local": local_tts,
            "openai": openai_tts,
            "elevenlabs": eleven_tts,
        }
    )
    client = TestClient(
        create_app(
            workspace_dir=tmp_path / "workspace",
            llm_provider=fake_llm,
            tts_provider=registry,
        )
    )

    providers_res = client.get("/api/tts/providers")
    assert providers_res.status_code == 200
    assert providers_res.json() == {"providers": ["elevenlabs", "local", "openai"]}

    slug, openai_npc = _seed_campaign_and_npc(
        client, name="Lady Vesper", provider="openai", voice_id="nova"
    )
    eleven_res = client.post(
        f"/api/campaigns/{slug}/npcs",
        json={
            "name": "Gloom Prophet",
            "role": "Seer",
            "voice": {"provider": "elevenlabs", "voice_id": "voice_abc123"},
        },
    )
    assert eleven_res.status_code == 201
    eleven_npc = eleven_res.json()["slug"]

    r1 = client.post(
        f"/api/campaigns/{slug}/npcs/{openai_npc}/dialogue",
        json={"prompt": "Speak.", "stream_audio": True},
    )
    assert r1.status_code == 200
    audio1 = [e["audio"] for e in _parse_sse_events(r1.text) if "audio" in e]
    assert len(audio1) == 1
    assert audio1[0]["provider"] == "openai"
    assert audio1[0]["voice_id"] == "nova"
    assert audio1[0]["media_type"] == "audio/mpeg"
    assert len(openai_tts.calls) == 1
    assert len(local_tts.calls) == 0
    assert len(eleven_tts.calls) == 0

    r2 = client.post(
        f"/api/campaigns/{slug}/npcs/{eleven_npc}/dialogue",
        json={"prompt": "Speak.", "stream_audio": True},
    )
    assert r2.status_code == 200
    audio2 = [e["audio"] for e in _parse_sse_events(r2.text) if "audio" in e]
    assert len(audio2) == 1
    assert audio2[0]["provider"] == "elevenlabs"
    assert audio2[0]["voice_id"] == "voice_abc123"
    assert len(eleven_tts.calls) == 1


def test_unknown_tts_provider_emits_audio_error_without_breaking_text_stream(
    tmp_path: Path,
) -> None:
    fake_llm = FakeLLMProvider(tokens=["Still ", "speaking."])
    registry = TTSProviderRegistry(providers={"local": FakeTTSProvider("local")})
    client = TestClient(
        create_app(
            workspace_dir=tmp_path / "workspace",
            llm_provider=fake_llm,
            tts_provider=registry,
        )
    )
    slug, npc_slug = _seed_campaign_and_npc(
        client, name="Broken Voice", provider="nonexistent", voice_id="x"
    )

    res = client.post(
        f"/api/campaigns/{slug}/npcs/{npc_slug}/dialogue",
        json={"prompt": "Hello?", "stream_audio": True},
    )
    assert res.status_code == 200
    events = _parse_sse_events(res.text)
    assert any("audio_error" in e for e in events)
    assert not any("audio" in e for e in events)
    assert "".join(str(e["token"]) for e in events if "token" in e) == "Still speaking."
    assert events[-1].get("done") is True


def test_piper_uses_configured_model_path_and_model_json_sample_rate(
    tmp_path: Path, monkeypatch
) -> None:
    import io
    import json
    import subprocess
    import wave
    from omen.tts import LocalTTSProvider

    model_file = tmp_path / "en_US-lessac-low.onnx"
    model_file.write_bytes(b"fake-onnx")
    config_file = tmp_path / "en_US-lessac-low.onnx.json"
    config_file.write_text(json.dumps({"audio": {"sample_rate": 16000}}), encoding="utf-8")

    captured_cmd: list[str] = []

    def fake_run(cmd, **kwargs):
        captured_cmd.extend(cmd)
        return subprocess.CompletedProcess(cmd, 0, stdout=b"\x00\x01" * 16, stderr=b"")

    monkeypatch.delenv("OMEN_LOCAL_TTS_URL", raising=False)
    monkeypatch.setenv("OMEN_PIPER_MODEL", str(model_file))
    monkeypatch.setattr("omen.tts.shutil.which", lambda name: "/usr/bin/piper")
    monkeypatch.setattr("omen.tts.subprocess.run", fake_run)

    provider = LocalTTSProvider()
    # Passing a Kokoro-style voice_id must NOT override the Piper model path
    chunk = provider.synthesize("Greetings, traveler.", voice_id="af_heart")

    assert captured_cmd[:3] == ["/usr/bin/piper", "--model", str(model_file)]
    assert chunk.media_type == "audio/wav"
    with wave.open(io.BytesIO(chunk.audio), "rb") as wf:
        assert wf.getframerate() == 16000
        assert wf.getnchannels() == 1
        assert wf.getsampwidth() == 2

