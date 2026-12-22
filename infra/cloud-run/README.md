# Cloud Run deployment example

[deploy.example.yml](deploy.example.yml) builds both images, pushes them to Artifact Registry and deploys them to Cloud Run. It is inactive and has not been run in this form. Every identifier in it is a placeholder.

## Prerequisites

- An Artifact Registry Docker repository named `vibriq`.
- A Workload Identity Federation provider restricted to this GitHub repository. It issues short-lived credentials, so no service account key is stored in GitHub.
- A deployer service account that can push images, deploy to Cloud Run and act as the two runtime accounts.
- A runtime service account for each service, with access only to the secrets it reads.
- Secret Manager secrets `vibriq-upload-key` and `vibriq-dashboard-key`.

To use it, replace the placeholders and copy the file to `.github/workflows/`.

## Persistence

Cloud Run's filesystem is held in memory and is lost whenever an instance stops, so the default SQLite database suits a demonstration only. A lasting deployment needs Cloud SQL:

- Add a PostgreSQL driver to `backend/pyproject.toml` and set `VIBRIQ_DATABASE_URL`. The backend uses no SQLite-specific queries, but it has not been tested on PostgreSQL.
- Add a migration tool. The backend creates missing tables at startup and does not alter existing ones.

Running more than one instance also needs a durable job queue in place of in-process background tasks, and a limit on waiting recordings that is shared between instances. At startup the backend marks unfinished results as failed, which is only correct when no other instance is working on them.
