"""The `omen` package under test is the one in this tree, not the main checkout.

Worktrees symlink `backend/.venv` from the main checkout, whose editable install
maps `omen` to the main tree. `./check` must prepend this tree's `backend/` to
`PYTHONPATH` so pytest, mypy and check_standards.py resolve the tree being checked.
"""

from pathlib import Path

import omen


def test_omen_package_resolves_to_this_tree() -> None:
    expected = (Path(__file__).resolve().parent.parent / "omen").resolve()
    assert Path(omen.__file__).resolve().is_relative_to(expected), (
        f"import omen resolved to {omen.__file__}, outside this tree ({expected})"
    )
