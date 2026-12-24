"""Exercise the PyTorch adapter with mocks and an empty state dictionary."""

from __future__ import annotations

from pathlib import Path
from typing import TYPE_CHECKING
from unittest.mock import Mock

import pytest
from pydantic import SecretStr

from app.config import Settings
from app.ml_engine import load_scorer
from app.spectral import Peak

if TYPE_CHECKING:
    import torch
else:
    torch = pytest.importorskip("torch")


def make_predictor() -> Mock:
    return Mock()


def settings(weights: Path | None) -> Settings:
    return Settings(
        database_url=SecretStr("postgresql://unused"),
        model_factory="tests.test_ml_engine:make_predictor",
        model_weights=None if weights is None else str(weights),
    )


def test_adapter_inputs(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    path = tmp_path / "empty.pt"
    torch.save({}, path)
    predictor = Mock(return_value=torch.tensor(0.75))
    monkeypatch.setattr("tests.test_ml_engine.make_predictor", lambda: predictor)
    scorer = load_scorer(settings(path))
    assert scorer is not None
    predictor.load_state_dict.assert_called_once_with({})
    predictor.eval.assert_called_once_with()
    assert scorer.score(Peak(3.5, 0.1, 20.0, at_band_edge=False)) == pytest.approx(0.75)
    predictor.assert_called_once()
    torch.testing.assert_close(predictor.call_args.args[0], torch.tensor([3.5, 20.0]))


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
