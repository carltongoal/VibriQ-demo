"""The integration contract for optional anomaly scoring.

No model is included. A compatible implementation and its weights are supplied externally and
have to be configured deliberately. Without them results are stored as unscored: nothing
stands in for a score. A model receives only the two values that the API already publishes.

The architecture is ordinary Python code, named by VIBRIQ_MODEL_FACTORY as
"package.module:function", and the weights are a state_dict file. Keeping the two apart
lets the weights be loaded with weights_only=True, which limits unpickling to tensors, plain
containers and an allowlist of types. That greatly reduces the risk of a file running code,
but it is not a sandbox: PyTorch has had flaws that bypassed it, and a hostile file could
still exhaust memory or crash the process. Both the factory and the weights must come from
a trusted source.
"""

import importlib
import logging
from typing import Protocol

from app.config import Settings
from app.spectral import Peak

logger = logging.getLogger(__name__)


class AnomalyScorer(Protocol):
    def score(self, peak: Peak) -> float:
        """Return a score. Higher values are compared with VIBRIQ_ANOMALY_THRESHOLD."""
        ...


class TorchScorer:
    """Runs a module that takes the tensor [frequency_hz, peak_to_background_db].

    It must return a scalar.
    """

    def __init__(self, factory: str, weights_path: str) -> None:
        import torch  # imported here because it is an optional dependency

        module_name, _, function_name = factory.partition(":")
        self._torch = torch
        self._model: torch.nn.Module = getattr(
            importlib.import_module(module_name), function_name
        )()
        self._model.load_state_dict(torch.load(weights_path, map_location="cpu", weights_only=True))
        self._model.eval()

    def score(self, peak: Peak) -> float:
        with self._torch.inference_mode():
            return float(
                self._model(self._torch.tensor([peak.frequency_hz, peak.peak_to_background_db]))
            )


def load_scorer(settings: Settings) -> AnomalyScorer | None:
    """Return the configured scorer, or None when scoring is not configured.

    A configured model that cannot be loaded raises, so that a deployment error stops
    startup instead of quietly turning scoring off.
    """
    if settings.model_factory is None and settings.model_weights is None:
        logger.info("No model configured. Results will be unscored.")
        return None
    if settings.model_factory is None or settings.model_weights is None:
        raise ValueError("VIBRIQ_MODEL_FACTORY and VIBRIQ_MODEL_WEIGHTS must be set together")
    return TorchScorer(settings.model_factory, settings.model_weights)
