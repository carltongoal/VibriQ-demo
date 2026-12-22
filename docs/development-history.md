# Development history

| Period | Work | Evidence |
|---|---|---|
| August 2025 | SpanSense, the first version: Flutter app and Python services | File modification dates |
| September to November 2025 | Mobile prototypes | File modification dates |
| 10 to 11 December 2025 | VibriQ: FastAPI backend, React dashboard, PyTorch, Docker and Cloud Run | Private Git history, 22 commits |
| December 2026 | Public version | This repository's Git history |

File modification dates are weaker evidence than commits, because copying or editing a file can change them. No Git history survives from before 10 December 2025. This repository starts a new history and does not reproduce the 2025 commits.

## This repository

The Flutter, FastAPI, SQLAlchemy, React, PyTorch, Docker and Cloud Run components and the visual design come from the 2025 project. In December 2026 they were restructured into smaller modules for this public version, with strict type checking, tests, dependency lockfiles and CI.

The signal processing was replaced with a standard method for demonstration, and the scoring interface was made generic. The private application's methods, limits and model are not included.

## Authorship

VibriQ was conceived, directed and developed by the owner of this repository. Cursor, an AI-assisted editor, was used during the 2025 development. In December 2026, Claude assisted with the review, corrections, refactoring and tests.
