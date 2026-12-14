# OCE Connections

Run one HTTPS service and import its **Streamable HTTP MCP URL** in OCE.
OCE saves each connection and grants an Agent access. Connections issues OAuth
tokens, binds each grant to one Composio account and records dispatch receipts.
Composio holds the provider credential. Agents need no installed executable,
skill, provider key or account ID.

## Run the service

Use Node.js 24.16+ and a fresh persistent SQLite database. The example exposes
one read-only [Notion action](https://docs.composio.dev/toolkits/notion).
Replace both example domains with your own. Build the tagged service with
pnpm 10.33.0. The v0.4.0 registry visibility check blocked attachment of
the installable tarball to the GitHub Release.

```sh
git clone --branch v0.4.0 --depth 1 https://github.com/raw-labs/oce-connections-plugin.git
cd oce-connections-plugin
pnpm install --frozen-lockfile
pnpm build
mkdir -p .local/tls
cp dev/service.example.json .local/service.json
# Configure the file, TLS and environment as described below before starting.
node dist/main.js .local/service.json
```

1. Route public HTTPS port 443 to the service's TLS listener on 8443. Preserve
   the public Host and path. Use a trusted certificate covering the issuer and
   every resource host. Discovery needs public DNS answers only, no redirects.
   `GET /healthz` on the issuer returns `{"status":"ok"}`.
2. In a dedicated Composio project, enable
   [Callback identity verification](https://docs.composio.dev/reference/api-reference/connected-accounts#callback-identity-verification)
   at `https://connections.example.com/oauth/complete`. Supply
   `COMPOSIO_API_KEY` only to the service. The service resolves or creates a
   managed OAuth configuration. To pin one, set `authConfigIds` by connector ID.
   Enrollment requires verified OAuth consent. API-key-only connectors are excluded.
3. Edit [the configuration](dev/service.example.json). Set `origin` to the
   canonical issuer, use a [catalog](assets/catalog.json) connector ID, and
   register the exact MCP URL in both `resources` and the client's `resources`.
   Set `redirectUris` to OCE's callback URL. Supply a separate random secret
   of at least 32 printable characters as `OCE_CONNECTIONS_CLIENT_SECRET`.
4. Review each allowed action before listing its exact ID under `readActions`
   or `writeActions`. Only put verified read-only operations in `readActions`.
   The lists define the authority of each tool. OCE grants a whole tool at a time.
   For narrower access, configure another resource with a smaller list. Policy
   changes require fresh consent. Provider permissions still apply.

## Connect in OCE

For the bundle trial use Kubernetes, a dedicated Codex Agent, `occ-plugin`,
a model API key, OCC TokenService and a compatible Sandbox and Credential Proxy
for managed delivery. The same URL targets dedicated OpenClaw. Embedded Assistant
cannot use imports. Keep HTTPS enforcement enabled. Verify the proxy enforces
encrypted delivery before using real credentials. The pinned OpenShell docs
flag a limitation on requiring TLS before substitution. The service accepts
only TLS and cannot enforce a proxy's transport choices.

1. In **Plugins**, import a remote MCP server by URL. Preview and publish
   `https://connections.example.com/mcp/notion` in the trial Namespace.
   This creates the plugin entry. OAuth registration is separate.
2. Under **Credentials → Connection templates**, create an OAuth template using
   **MCP discovery** (`mcp_discovery`) for the identical URL. Verify the values
   below and save. Copy the displayed **Callback URL** exactly into the service
   client registration and restart the service if it changed.
3. Select **Register client**, use the client ID and secret configured above
   with `client_secret_basic`, and allow only the discovered token URL.
4. In the Agent's Namespace, sign in through the template and client. Finish
   Composio consent in the same browser, then save the Credential Source.
   In the Agent's plugin picker select **Managed**, this Source and the four
   read tools below. Public discovery without a grant returns HTTP 401.
5. Ask the Agent to search for `NOTION_WHO_AM_I`, describe it and call it
   with the returned version. Check the receipt using the same request ID.

| Trial setting                                       | Value                                               |
| --------------------------------------------------- | --------------------------------------------------- |
| Server URL and OAuth resource                       | `https://connections.example.com/mcp/notion`        |
| Issuer                                              | `https://connections.example.com`                   |
| Authorization, token and revocation paths on issuer | `/oauth/authorize`, `/oauth/token`, `/oauth/revoke` |
| OCE callback for this issuer                        | `https://oce.example.com/oauth/callback`            |
| Client ID and scope                                 | `oce-connections`, `connections.read`               |
| Authorization parameters                            | Leave empty. The resource selects the connector.    |

Sign in again for a second account and choose its Source independently.
One Agent can select one managed Source per server. For simultaneous accounts,
use distinct public hostnames on 443, each with its own resource URL, import,
template and enrollment. Different paths on one host still share a credential
destination in this OCE version. Do not share OAuth grants between URLs.

## Tools and limits

| Tool                   | Inputs and behavior                                                                                                                                       |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `connections_search`   | Optional `query`, `limit` and `cursor`. Lists allowed actions in the active account's toolkit. Refreshes the five-minute catalog after expiry or restart. |
| `connections_describe` | `actionId`. Returns the schema, version and tool name. Search again on `catalog_refresh_required`.                                                        |
| `connections_call`     | `actionId`, exact `version`, new UUID `requestId` and JSON object `arguments` up to 128 KiB. Runs reads only. Provider schemas are advisory.              |
| `connections_receipt`  | `requestId`, optional `cursor`. For paged results follow `result.nextCursor` until null, concatenate `result.text` pages and parse the JSON.              |
| `connections_write`    | Same inputs as call. Requires configured writes, both `connections.read` and `connections.write` scopes and tool enablement in OCE.                       |

The service records a receipt before dispatch. Identical retries on one grant
return the recorded outcome. Reusing a UUID with changed inputs fails. For
`outcome_unknown`, check the receipt and reconcile with the provider before
any further mutation. Interrupted dispatches are never automatically replayed.
Results expire after seven days. Receipt IDs and outcomes persist. Protect the
database, run one process per database and stop it before backup. The queue
allows eight dispatches per grant and 128 operations overall.

The issuer publishes `/.well-known/oauth-authorization-server`. Each MCP host
serves `/.well-known/oauth-protected-resource` followed by its MCP path. Use
authorization code with S256 PKCE and the exact resource for authorization,
exchange and refresh. One enrollment per browser lasts up to ten minutes
(32 pending per service). The browser ticket and Composio session proof
must match the original subject, account, toolkit and auth configuration.
Codes last two minutes, access tokens five minutes and rotating refresh tokens
30 days. Revoke a grant via `/oauth/revoke`. An in-flight action can finish.
Deleting the underlying account is a separate Composio operation.

## Verify from source

Use pnpm 10.33.0, Node.js 24.16+ and OpenSSL. Tests need loopback listeners.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm build
pnpm inspect:package
# Optional, with dependencies installed at the OCE revision below
OCE_CHECKOUT=/path/to/openclaw-enterprise pnpm test:oce
```

The local HTTPS suite uses the MCP SDK, two GitHub accounts and Slack against
a controlled Composio backend. The optional test runs the actual importer,
discovery, OAuth and managed tool selection code at
`8d825459c1656a264e15188e2dd8ebbfbd7c3bca` with test DNS and local HTTPS routing.
Neither test deploys an Agent or uses a live Composio account.

See [releases](RELEASING.md) and [third-party notices](THIRD_PARTY_NOTICES.md).
