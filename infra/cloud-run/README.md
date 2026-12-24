# Cloud Run deployment example

[deploy.example.yml](deploy.example.yml) is a GitHub Actions workflow that builds both images, pushes them to Artifact Registry, migrates a Cloud SQL database and deploys to Cloud Run. It is a reference with placeholder identifiers. It is inactive and has not been deployed.

## Architecture

| Part | Identity | Access |
|---|---|---|
| `vibriq-migrate` job | `vibriq-migrate` | Connects to the database as the owner of the tables |
| `vibriq-backend` service | `vibriq-backend` | Connects as a role that can read and write rows but not change tables |
| `vibriq-dashboard` service | `vibriq-dashboard` | No database access and no secrets |

GitHub authenticates through Workload Identity Federation, which issues short-lived credentials, so no service account key is stored. Both services accept public requests, and the backend checks every user's session and permissions.

The backend runs as one instance with its CPU always allocated, because it analyses recordings after answering the upload. A recording waiting in an instance that stops is lost, and is marked as failed within a few minutes so that the user can record again. The old and new instances can overlap safely during a deployment.

## Prerequisites

- An Artifact Registry Docker repository named `vibriq`.
- A Workload Identity Federation provider restricted to this GitHub repository.
- A deployer service account that can push images, deploy to Cloud Run and act as the three identities above.
- A Cloud SQL for PostgreSQL 18 instance with a `vibriq` database. The migration and backend identities need the Cloud SQL Client role.
- Two Secret Manager secrets, each readable by one identity only: `vibriq-migrate-database-url` and `vibriq-database-url`. Both have this form:

  ```
  postgresql+psycopg://ROLE:PASSWORD@/vibriq?host=/cloudsql/PROJECT:REGION:INSTANCE
  ```

Create the two database roles before the first deployment, signed in as the Cloud SQL administrator:

```sql
CREATE ROLE vibriq_migrate LOGIN PASSWORD '...';
CREATE ROLE vibriq_backend LOGIN PASSWORD '...';
GRANT CREATE, USAGE ON SCHEMA public TO vibriq_migrate;
GRANT USAGE ON SCHEMA public TO vibriq_backend;
GRANT vibriq_migrate TO CURRENT_USER;
ALTER DEFAULT PRIVILEGES FOR ROLE vibriq_migrate IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO vibriq_backend;
ALTER DEFAULT PRIVILEGES FOR ROLE vibriq_migrate IN SCHEMA public
  GRANT USAGE ON SEQUENCES TO vibriq_backend;
```

## Configuration

1. Replace the placeholders in the workflow.
2. Copy it to `.github/workflows/` and run it from the Actions tab.
3. Create accounts and sites with `python -m app.manage`, connected through the [Cloud SQL Auth Proxy](https://cloud.google.com/sql/docs/postgres/sql-proxy).

The backend limits sign-in attempts for each account. Limits for each client address belong at the edge, for example in a Cloud Armor policy on a load balancer.
