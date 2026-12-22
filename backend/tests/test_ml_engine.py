"""Model attachment. The modules here are stand-ins and carry no trained behaviour."""

from __future__ import annotations

from pathlib import Path
from typing import TYPE_CHECKING

import pytest

from app.config import Settings
from app.ml_engine import load_scorer
from app.spectral import Peak

if TYPE_CHECKING:
    import torch
else:
    torch = pytest.importorskip("torch")


def build_stand_in() -> torch.nn.Module:
    class WeightedTotal(torch.nn.Module):
        def __init__(self) -> None:
            super().__init__()
            self.gain = torch.nn.Parameter(torch.tensor(1.0))

        def forward(self, values: torch.Tensor) -> torch.Tensor:
            return self.gain * values.sum()

    return WeightedTotal()


def settings(weights: Path | None) -> Settings:
    return Settings(
        upload_key="upload-key-for-tests",
        dashboard_key="dashboard-key-for-tests",
        model_factory="tests.test_ml_engine:build_stand_in",
        model_weights=None if weights is None else str(weights),
    )


def test_weights_file_determines_the_score(tmp_path: Path) -> None:
    path = tmp_path / "weights.pt"
    torch.save({"gain": torch.tensor(3.0)}, path)
    scorer = load_scorer(settings(path))
    assert scorer is not None
    assert scorer.score(Peak(3.5, 0.1, 20.0, at_band_edge=False)) == pytest.approx(70.5)


class Exploit:
    def __init__(self, marker: Path) -> None:
        self.marker = marker

    def __reduce__(self) -> tuple[object, tuple[Path]]:
        return Path.touch, (self.marker,)


def test_a_disallowed_pickled_object_is_refused(tmp_path: Path) -> None:
    """Shows that weights-only mode is in use, not that every hostile file is harmless."""
    path, marker = tmp_path / "weights.pt", tmp_path / "executed"
    torch.save({"gain": Exploit(marker)}, path)
    with pytest.raises(Exception, match=r"[Ww]eights"):
        load_scorer(settings(path))
    assert not marker.exists()


def test_partial_or_missing_model_configuration_stops_startup(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="must be set together"):
        load_scorer(settings(None))
    with pytest.raises(FileNotFoundError):
        load_scorer(settings(tmp_path / "absent.pt"))
