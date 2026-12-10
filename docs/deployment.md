# Deploying to Azure

The same setup as Nightfall Keep, in one resource group:

| Part | Azure resource | Notes |
|------|----------------|-------|
| Client (`client/dist`) | Static Web App, Free | Built in CI with `VITE_SERVER_URL` set to the server |
| Server (`server/` + `shared/`) | Linux App Service (Web App), B1, Node 22 | WebSockets on, Always On, `/health` health check, `CLIENT_ORIGINS` set to the client URL. Starts with `node server/index.js` |
| Monitoring | Application Insights on a Log Analytics workspace | Created by the Bicep; the server starts sending its errors in M6 |

The templates are in `infra/` (`main.bicep` plus `modules/`). Rooms live in
memory, so the server runs on **one instance**. Never scale it out. A deploy
restarts it and closes every open room.

Cost: B1 is about US$13 a month; the Static Web App is free.

## Workflows

- **`.github/workflows/checks.yml`**: lint, shared/server/client tests, the
  client build, and Bicep build and lint. `cd.yml` runs it.
- **`.github/workflows/cd.yml`** runs on every push to `main` and from the Actions tab:
  1. The checks.
  2. Deploy the Bicep.
  3. Deploy the server and the client in parallel.
  4. Smoke test (`npm run smoke` in `client/`): `/health`, the client page,
     and a real socket that creates a room and votes.

  **Until the setup below is done, only step 1 runs.** The deploy jobs are
  skipped (not failed) while the `AZURE_RESOURCE_GROUP` variable is empty.

## One-time setup

You need the Azure CLI (`az login`) and the GitHub CLI (`gh auth login`). Run
these in Git Bash from the repo root.

**1. Create the resource group and a service principal** that GitHub Actions
signs in as, limited to that resource group. The last command prints a JSON
object with `clientId`, `clientSecret`, `subscriptionId` and `tenantId`.

```bash
RG=avatar-poker-rg
LOCATION=centralus
az group create --name $RG --location $LOCATION

az ad sp create-for-rbac --name avatar-poker-github --role Contributor \
  --scopes $(az group show --name $RG --query id -o tsv) --json-auth > sp.json
```

**2. Give GitHub the credentials and the resource group:**

```bash
gh secret set AZURE_CREDENTIALS --repo brandonDeCook/avatar-planning-poker < sp.json
gh variable set AZURE_RESOURCE_GROUP --repo brandonDeCook/avatar-planning-poker --body avatar-poker-rg
rm sp.json
```

If the first deploy fails with `MissingSubscriptionRegistration`, register the
monitoring providers once, then run Deploy again:

```bash
az provider register -n Microsoft.OperationalInsights
az provider register -n Microsoft.Insights
```

**3. Deploy.** Run **Deploy** from the Actions tab (or push to `main`).

## Changing the setup

- Names, regions and plan size: `infra/main.bicepparam`.
- Custom domain: add it to the Static Web App in the portal, then add its
  `https://` origin to `extraClientOrigins` so the server accepts it.
- Checking a deployment by hand: `cd client && npm run smoke -- <server url> <client url>`.
