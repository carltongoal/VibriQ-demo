# Cloud Run deployment example

[deploy.example.yml](deploy.example.yml) is a GitHub Actions workflow that builds both images, pushes them to Artifact Registry and deploys them to Cloud Run. It is provided as a reference, uses placeholder identifiers and has not been deployed.

## Architecture

| Service | Access | Configuration |
|---|---|---|
| `vibriq-backend` | Public endpoint, protected by API keys | One instance, with CPU always allocated for background analysis |
| `vibriq-dashboard` | Restricted by Cloud Run IAM | Reads from the backend through `BACKEND_URL` |

GitHub authenticates through Workload Identity Federation, which issues short-lived credentials, so no service account key is stored. Each service runs under its own service account and reads its API keys from Secret Manager.

## Prerequisites

- An Artifact Registry Docker repository named `vibriq`.
- A Workload Identity Federation provider restricted to the GitHub repository.
- A deployer service account that can push images, deploy to Cloud Run and act as the two runtime accounts.
- A runtime service account for each service, with access only to the secrets it reads.
- Secret Manager secrets `vibriq-upload-key` and `vibriq-dashboard-key`, with different values.

## Configuration

1. Replace the project ID, region, registry and identity provider placeholders in the workflow.
2. Copy it to `.github/workflows/` and run it manually from the Actions tab.

The default SQLite database is temporary on Cloud Run. For persistent data, add a PostgreSQL driver such as `psycopg` to the backend and point `VIBRIQ_DATABASE_URL` at a Cloud SQL for PostgreSQL database. The backend's API tests pass on PostgreSQL 16.
