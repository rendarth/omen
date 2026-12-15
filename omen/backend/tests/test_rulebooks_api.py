from pathlib import Path

import pymupdf
from fastapi.testclient import TestClient

from omen.main import create_app


class FakeEmbeddingProvider:
    """Deterministic embedding provider for API-seam tests."""

    dimensions = 8

    def embed(self, texts: list[str]) -> list[list[float]]:
        vectors: list[list[float]] = []
        for text in texts:
            lower = text.lower()
            vec = [
                1.0 if "grapple" in lower or "wrestle" in lower else 0.0,
                1.0 if "spell" in lower or "magic" in lower else 0.0,
                1.0 if "armor" in lower or "shield" in lower else 0.0,
                1.0 if "stealth" in lower or "sneak" in lower else 0.0,
                1.0 if "initiative" in lower or "combat" in lower else 0.0,
                1.0 if "poison" in lower or "venom" in lower else 0.0,
                1.0 if "rest" in lower or "heal" in lower else 0.0,
                0.1,
            ]
            vectors.append(vec)
        return vectors


def _make_client(tmp_path: Path) -> TestClient:
    app = create_app(
        workspace_dir=tmp_path / "workspace",
        embedding_provider=FakeEmbeddingProvider(),
    )
    return TestClient(app)


def test_upload_and_search_markdown_rulebook(tmp_path: Path) -> None:
    client = _make_client(tmp_path)

    md_content = (
        "# Combat Rules\n\n"
        "To grapple a creature, make a contested Strength (Athletics) check.\n\n"
        "# Magic\n\n"
        "Casting a spell requires verbal, somatic, or material components."
    ).encode("utf-8")

    upload = client.post(
        "/api/system-profiles/generic/rulebooks",
        files={"file": ("srd-rules.md", md_content, "text/markdown")},
    )
    assert upload.status_code == 201
    rulebook = upload.json()
    assert rulebook["filename"] == "srd-rules.md"
    assert rulebook["system_profile"] == "generic"
    assert rulebook["chunk_count"] >= 1

    listed = client.get("/api/system-profiles/generic/rulebooks")
    assert listed.status_code == 200
    assert len(listed.json()) == 1
    assert listed.json()[0]["id"] == rulebook["id"]

    # Hybrid search: "wrestle" matches semantically via FakeEmbeddingProvider even without exact keyword
    search = client.get(
        "/api/system-profiles/generic/rulebooks/search",
        params={"q": "wrestle"},
    )
    assert search.status_code == 200
    results = search.json()
    assert len(results) >= 1
    assert "grapple" in results[0]["content"].lower()
    assert results[0]["filename"] == "srd-rules.md"
    assert results[0]["page"] is None


def _build_test_pdf() -> bytes:
    doc = pymupdf.open()
    # Page 1: insert bottom block first, then top block to verify top-to-bottom sorting
    page1 = doc.new_page(width=612, height=792)
    page1.insert_text((72, 300), "Second block: Stealth checks let you sneak past guards.")
    page1.insert_text((72, 100), "First block: Initiative determines combat turn order.")
    # Page 2: poison rules
    page2 = doc.new_page(width=612, height=792)
    page2.insert_text((72, 100), "Deadly poison deals 2d6 damage on a failed save.")
    pdf_bytes = doc.tobytes()
    doc.close()
    return pdf_bytes


def test_upload_and_search_pdf_with_page_attribution_and_reading_order(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    pdf_bytes = _build_test_pdf()

    upload = client.post(
        "/api/system-profiles/generic/rulebooks",
        files={"file": ("core-rules.pdf", pdf_bytes, "application/pdf")},
    )
    assert upload.status_code == 201
    assert upload.json()["chunk_count"] >= 2

    # Verify page 1 reading order (top block appears before bottom block)
    page1_search = client.get(
        "/api/system-profiles/generic/rulebooks/search",
        params={"q": "initiative"},
    )
    assert page1_search.status_code == 200
    results1 = page1_search.json()
    assert len(results1) >= 1
    assert results1[0]["page"] == 1
    assert results1[0]["filename"] == "core-rules.pdf"
    content = results1[0]["content"]
    assert content.index("First block") < content.index("Second block")

    # Verify page 2 attribution
    page2_search = client.get(
        "/api/system-profiles/generic/rulebooks/search",
        params={"q": "venom"},
    )
    assert page2_search.status_code == 200
    results2 = page2_search.json()
    assert len(results2) >= 1
    assert results2[0]["page"] == 2
    assert "poison" in results2[0]["content"].lower()


def test_upload_text_rulebook_and_profile_isolation(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    txt_bytes = b"A short rest allows a character to spend Hit Dice and heal wounds."

    upload = client.post(
        "/api/system-profiles/generic/rulebooks",
        files={"file": ("house-rules.txt", txt_bytes, "text/plain")},
    )
    assert upload.status_code == 201

    # Search in generic finds it
    found = client.get(
        "/api/system-profiles/generic/rulebooks/search",
        params={"q": "Hit Dice"},
    )
    assert found.status_code == 200
    assert len(found.json()) == 1
    assert "short rest" in found.json()[0]["content"].lower()

    # Search in another profile does not leak it
    other_profiles = client.get("/api/system-profiles").json()
    other_id = next(p["id"] for p in other_profiles if p["id"] != "generic")
    isolated = client.get(
        f"/api/system-profiles/{other_id}/rulebooks/search",
        params={"q": "Hit Dice"},
    )
    assert isolated.status_code == 200
    assert isolated.json() == []


def test_delete_rulebook_removes_from_list_and_search(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    upload = client.post(
        "/api/system-profiles/generic/rulebooks",
        files={"file": ("armor.txt", b"Plate armor grants AC 18.", "text/plain")},
    )
    assert upload.status_code == 201
    rulebook_id = upload.json()["id"]

    deleted = client.delete(f"/api/system-profiles/generic/rulebooks/{rulebook_id}")
    assert deleted.status_code == 204

    assert client.get("/api/system-profiles/generic/rulebooks").json() == []
    assert (
        client.get(
            "/api/system-profiles/generic/rulebooks/search",
            params={"q": "plate armor"},
        ).json()
        == []
    )


def test_rulebook_validation_errors(tmp_path: Path) -> None:
    client = _make_client(tmp_path)

    # Unknown profile
    resp = client.get("/api/system-profiles/nonexistent/rulebooks")
    assert resp.status_code == 404

    # Unsupported extension
    bad_ext = client.post(
        "/api/system-profiles/generic/rulebooks",
        files={"file": ("image.png", b"\x89PNG", "image/png")},
    )
    assert bad_ext.status_code == 400

    # Empty file
    empty = client.post(
        "/api/system-profiles/generic/rulebooks",
        files={"file": ("empty.txt", b"", "text/plain")},
    )
    assert empty.status_code == 400
