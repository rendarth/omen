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
        b"# Combat Rules\n\n"
        b"To grapple a creature, make a contested Strength (Athletics) check.\n\n"
        b"# Magic\n\n"
        b"Casting a spell requires verbal, somatic, or material components."
    )

    upload = client.post(
        "/api/sourcebooks",
        files={"file": ("srd-rules.md", md_content, "text/markdown")},
    )
    assert upload.status_code == 201
    sourcebook = upload.json()
    assert sourcebook["filename"] == "srd-rules.md"
    assert sourcebook["chunk_count"] >= 1
    assert (
        client.post(f"/api/system-profiles/generic/sourcebooks/{sourcebook['id']}").status_code
        == 200
    )

    listed = client.get("/api/system-profiles/generic/sourcebooks")
    assert listed.status_code == 200
    assert len(listed.json()) == 1
    assert listed.json()[0]["id"] == sourcebook["id"]

    # Hybrid search: "wrestle" matches semantically via FakeEmbeddingProvider even without exact keyword
    search = client.get(
        "/api/system-profiles/generic/sourcebooks/search",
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
        "/api/sourcebooks",
        files={"file": ("core-rules.pdf", pdf_bytes, "application/pdf")},
    )
    assert upload.status_code == 201
    assert upload.json()["chunk_count"] >= 2
    assert (
        client.post(f"/api/system-profiles/generic/sourcebooks/{upload.json()['id']}").status_code
        == 200
    )

    # Verify page 1 reading order (top block appears before bottom block)
    page1_search = client.get(
        "/api/system-profiles/generic/sourcebooks/search",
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
        "/api/system-profiles/generic/sourcebooks/search",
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
        "/api/sourcebooks",
        files={"file": ("house-rules.txt", txt_bytes, "text/plain")},
    )
    assert upload.status_code == 201
    assert (
        client.post(f"/api/system-profiles/generic/sourcebooks/{upload.json()['id']}").status_code
        == 200
    )

    # Search in generic finds it
    found = client.get(
        "/api/system-profiles/generic/sourcebooks/search",
        params={"q": "Hit Dice"},
    )
    assert found.status_code == 200
    assert len(found.json()) == 1
    assert "short rest" in found.json()[0]["content"].lower()

    # Search in another profile does not leak it
    other_profiles = client.get("/api/system-profiles").json()
    other_id = next(p["id"] for p in other_profiles if p["id"] != "generic")
    isolated = client.get(
        f"/api/system-profiles/{other_id}/sourcebooks/search",
        params={"q": "Hit Dice"},
    )
    assert isolated.status_code == 200
    assert isolated.json() == []


def test_delete_sourcebook_removes_from_list_and_search(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    upload = client.post(
        "/api/sourcebooks",
        files={"file": ("armor.txt", b"Plate armor grants AC 18.", "text/plain")},
    )
    assert upload.status_code == 201
    sourcebook_id = upload.json()["id"]
    assert (
        client.post(f"/api/system-profiles/generic/sourcebooks/{sourcebook_id}").status_code == 200
    )

    deleted = client.delete(f"/api/system-profiles/generic/sourcebooks/{sourcebook_id}")
    assert deleted.status_code == 204

    assert client.get("/api/system-profiles/generic/sourcebooks").json() == []
    assert (
        client.get(
            "/api/system-profiles/generic/sourcebooks/search",
            params={"q": "plate armor"},
        ).json()
        == []
    )


def test_sourcebook_validation_errors(tmp_path: Path) -> None:
    client = _make_client(tmp_path)

    # Unknown profile
    resp = client.get("/api/system-profiles/nonexistent/sourcebooks")
    assert resp.status_code == 404

    # Unsupported extension
    bad_ext = client.post(
        "/api/sourcebooks",
        files={"file": ("image.png", b"\x89PNG", "image/png")},
    )
    assert bad_ext.status_code == 400

    # Empty file
    empty = client.post(
        "/api/sourcebooks",
        files={"file": ("empty.txt", b"", "text/plain")},
    )
    assert empty.status_code == 400


def test_global_library_upload_without_profile_with_tags(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    upload = client.post(
        "/api/sourcebooks",
        files={
            "file": ("manual.txt", b"Venom from a giant spider causes poison damage.", "text/plain")
        },
        data={"tags": ["Bestiary", "Rules"]},
    )
    assert upload.status_code == 201
    book = upload.json()
    assert book["tags"] == ["Rules", "Bestiary"]

    assert [b["id"] for b in client.get("/api/sourcebooks").json()] == [book["id"]]
    # Unattached books are not part of any System Profile
    assert client.get("/api/system-profiles/generic/sourcebooks").json() == []

    hits = client.get("/api/sourcebooks/search", params={"q": "venom"}).json()
    assert hits and hits[0]["sourcebook_id"] == book["id"]


def test_update_tags_and_reject_unknown_tag(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    book = client.post(
        "/api/sourcebooks",
        files={"file": ("a.txt", b"Some adventure text.", "text/plain")},
    ).json()
    assert book["tags"] == []

    updated = client.put(f"/api/sourcebooks/{book['id']}/tags", json={"tags": ["Adventure"]})
    assert updated.status_code == 200
    assert updated.json()["tags"] == ["Adventure"]

    assert (
        client.put(f"/api/sourcebooks/{book['id']}/tags", json={"tags": ["Nope"]}).status_code
        == 400
    )
    assert client.put("/api/sourcebooks/missing/tags", json={"tags": []}).status_code == 404
    bad = client.post(
        "/api/sourcebooks",
        files={"file": ("b.txt", b"text", "text/plain")},
        data={"tags": ["Nope"]},
    )
    assert bad.status_code == 400


def test_profile_detach_keeps_sourcebook_but_global_delete_removes_it(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    book = client.post(
        "/api/sourcebooks",
        files={"file": ("armor.txt", b"Plate armor grants AC 18.", "text/plain")},
    ).json()
    assert client.post(f"/api/system-profiles/generic/sourcebooks/{book['id']}").status_code == 200

    assert (
        client.delete(f"/api/system-profiles/generic/sourcebooks/{book['id']}").status_code == 204
    )
    assert [b["id"] for b in client.get("/api/sourcebooks").json()] == [book["id"]]

    assert client.delete(f"/api/sourcebooks/{book['id']}").status_code == 204
    assert client.get("/api/sourcebooks").json() == []
    assert client.get("/api/sourcebooks/search", params={"q": "plate armor"}).json() == []
    assert client.delete(f"/api/sourcebooks/{book['id']}").status_code == 404


def test_legacy_rulebooks_db_migrates_into_global_library(tmp_path: Path) -> None:
    import sqlite3

    import sqlite_vec

    workspace = tmp_path / "workspace"
    workspace.mkdir()
    conn = sqlite3.connect(workspace / "rulebooks.db")
    conn.enable_load_extension(True)
    sqlite_vec.load(conn)
    conn.executescript(
        """
        CREATE TABLE rulebooks (id TEXT PRIMARY KEY, system_profile TEXT NOT NULL, filename TEXT NOT NULL,
            content_type TEXT NOT NULL, chunk_count INTEGER NOT NULL, created_at TEXT NOT NULL);
        CREATE TABLE rulebook_chunks (id INTEGER PRIMARY KEY AUTOINCREMENT,
            rulebook_id TEXT NOT NULL REFERENCES rulebooks(id) ON DELETE CASCADE,
            system_profile TEXT NOT NULL, filename TEXT NOT NULL, page INTEGER,
            chunk_index INTEGER NOT NULL, content TEXT NOT NULL);
        CREATE VIRTUAL TABLE rulebook_chunks_fts USING fts5(content, content='rulebook_chunks', content_rowid='id');
        CREATE VIRTUAL TABLE rulebook_chunks_vec USING vec0(
            chunk_id INTEGER PRIMARY KEY, system_profile TEXT PARTITION KEY, embedding float[8]);
        INSERT INTO rulebooks VALUES ('old1', 'generic', 'old.txt', 'text/plain', 1, '2026-01-01T00:00:00+00:00');
        INSERT INTO rulebook_chunks VALUES (1, 'old1', 'generic', 'old.txt', NULL, 0, 'Sneak past the guards with stealth.');
        INSERT INTO rulebook_chunks_fts(rowid, content) VALUES (1, 'Sneak past the guards with stealth.');
        """
    )
    conn.execute(
        "INSERT INTO rulebook_chunks_vec(chunk_id, system_profile, embedding) VALUES (1, 'generic', ?)",
        (sqlite_vec.serialize_float32([0, 0, 0, 1, 0, 0, 0, 0.1]),),
    )
    conn.commit()
    conn.close()

    client = TestClient(
        create_app(workspace_dir=workspace, embedding_provider=FakeEmbeddingProvider())
    )
    assert [b["id"] for b in client.get("/api/system-profiles/generic/sourcebooks").json()] == [
        "old1"
    ]
    assert [b["id"] for b in client.get("/api/sourcebooks").json()] == ["old1"]
    hits = client.get(
        "/api/system-profiles/generic/sourcebooks/search", params={"q": "sneak"}
    ).json()
    assert hits and hits[0]["sourcebook_id"] == "old1"


def test_attach_and_detach_sourcebook_across_profiles_and_campaigns(tmp_path: Path) -> None:
    client = _make_client(tmp_path)

    # Upload two global sourcebooks without attaching to any profile
    core = client.post(
        "/api/sourcebooks",
        files={"file": ("core.txt", b"Core rules for combat and initiative.", "text/plain")},
        data={"tags": ["Rules"]},
    ).json()
    adventure = client.post(
        "/api/sourcebooks",
        files={"file": ("module.txt", b"Chapter 1: The sunken crypt.", "text/plain")},
        data={"tags": ["Adventure"]},
    ).json()

    # Attach core to two System Profiles (idempotent)
    assert client.post(f"/api/system-profiles/generic/sourcebooks/{core['id']}").status_code == 200
    assert client.post(f"/api/system-profiles/generic/sourcebooks/{core['id']}").status_code == 200
    assert client.post(f"/api/system-profiles/dnd5e/sourcebooks/{core['id']}").status_code == 200

    assert [b["id"] for b in client.get("/api/system-profiles/generic/sourcebooks").json()] == [
        core["id"]
    ]
    assert [b["id"] for b in client.get("/api/system-profiles/dnd5e/sourcebooks").json()] == [
        core["id"]
    ]

    # Create a campaign using generic profile and attach the adventure directly
    camp = client.post(
        "/api/campaigns",
        json={"name": "Crypt Delve", "system_profile": "generic"},
    ).json()
    slug = camp["slug"]

    assert client.post(f"/api/campaigns/{slug}/sourcebooks/{adventure['id']}").status_code == 200

    # Campaign list shows both the directly attached adventure and inherited core rules
    camp_books = {b["id"]: b for b in client.get(f"/api/campaigns/{slug}/sourcebooks").json()}
    assert set(camp_books.keys()) == {core["id"], adventure["id"]}
    assert camp_books[core["id"]]["inherited_from_profile"] is True
    assert camp_books[core["id"]]["attached_directly"] is False
    assert camp_books[adventure["id"]]["attached_directly"] is True
    assert camp_books[adventure["id"]]["inherited_from_profile"] is False

    # Detach adventure from campaign -> remains in global library
    assert client.delete(f"/api/campaigns/{slug}/sourcebooks/{adventure['id']}").status_code == 204
    assert [b["id"] for b in client.get(f"/api/campaigns/{slug}/sourcebooks").json()] == [
        core["id"]
    ]
    assert {b["id"] for b in client.get("/api/sourcebooks").json()} == {core["id"], adventure["id"]}

    # Detach core from generic -> still attached to dnd5e and still in global library
    assert (
        client.delete(f"/api/system-profiles/generic/sourcebooks/{core['id']}").status_code == 204
    )
    assert client.get("/api/system-profiles/generic/sourcebooks").json() == []
    assert [b["id"] for b in client.get("/api/system-profiles/dnd5e/sourcebooks").json()] == [
        core["id"]
    ]

    # 404s for unknown resources or already-detached links
    assert client.post("/api/system-profiles/generic/sourcebooks/missing").status_code == 404
    assert client.post(f"/api/campaigns/missing/sourcebooks/{core['id']}").status_code == 404
    assert client.delete(f"/api/campaigns/{slug}/sourcebooks/{adventure['id']}").status_code == 404


def test_campaign_unified_search_includes_direct_and_inherited_sourcebooks(tmp_path: Path) -> None:
    client = _make_client(tmp_path)

    profile_book = client.post(
        "/api/sourcebooks",
        files={"file": ("srd.txt", b"To grapple a foe, roll Strength.", "text/plain")},
    ).json()
    campaign_book = client.post(
        "/api/sourcebooks",
        files={"file": ("crypt.txt", b"The sunken crypt holds a magic sword.", "text/plain")},
    ).json()
    other_book = client.post(
        "/api/sourcebooks",
        files={"file": ("unrelated.txt", b"Spaceship warp drive grapple.", "text/plain")},
    ).json()

    client.post(f"/api/system-profiles/generic/sourcebooks/{profile_book['id']}")
    camp = client.post(
        "/api/campaigns",
        json={"name": "Unified Search Campaign", "system_profile": "generic"},
    ).json()
    slug = camp["slug"]
    client.post(f"/api/campaigns/{slug}/sourcebooks/{campaign_book['id']}")

    # Search finds inherited System Profile book
    grapple_hits = client.get(
        f"/api/campaigns/{slug}/sourcebooks/search", params={"q": "grapple"}
    ).json()
    hit_ids = {h["sourcebook_id"] for h in grapple_hits}
    assert profile_book["id"] in hit_ids
    assert other_book["id"] not in hit_ids

    # Search finds directly attached Campaign book
    crypt_hits = client.get(
        f"/api/campaigns/{slug}/sourcebooks/search", params={"q": "sunken crypt"}
    ).json()
    assert any(h["sourcebook_id"] == campaign_book["id"] for h in crypt_hits)

    # Unknown campaign returns 404
    assert (
        client.get("/api/campaigns/missing/sourcebooks/search", params={"q": "grapple"}).status_code
        == 404
    )
