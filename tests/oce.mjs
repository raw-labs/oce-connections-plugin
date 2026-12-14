// Optional contract test against a separately installed OCE checkout. No OCE runtime dependency.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { request } from "node:https";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { ComposioFixture } from "./helpers/composio.ts";
import {
  clientId,
  clientSecret,
  consent,
  fixture,
  redirectUri,
  location,
} from "./helpers/https.ts";

const checkout = resolve(process.env.OCE_CHECKOUT ?? "");
const expected = "8d825459c1656a264e15188e2dd8ebbfbd7c3bca";
assert.equal(
  execFileSync("git", ["-C", checkout, "rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim(),
  expected,
);
const load = (path) => import(pathToFileURL(join(checkout, path)).href);
const { inspectMcpUrl } = await load(
  "apps/controller/src/drivers/plugin/import-mcp-url.ts",
);
const { discoverMcpAuthorization } = await load(
  "apps/controller/src/connections/mcp-discovery.ts",
);
const { listMcpToolNames } = await load(
  "apps/controller/src/connections/mcp-tool-discovery.ts",
);
const { startBrowserAuthorization, exchangeAuthorizationCode } = await load(
  "packages/occ/src/browser-authorization.ts",
);
const { refreshPinnedOAuthGrant } = await load(
  "packages/occ/src/oauth-token-endpoint.ts",
);
const { publishedPluginId } = await load("packages/contracts/src/index.ts");
const {
  managedMcpSettings,
  deployableManagedMcpToolNames,
  managedMcpSlotAcceptsSource,
} = await load("apps/controller/src/drivers/plugin/managed-catalog.ts");

await test(
  "pinned OCE direct import, discovery, OAuth exchange, MCP selection and renewal",
  { timeout: 20000 },
  async (t) => {
    const issuer = "https://connections.example.com";
    const resource = issuer + "/mcp/github";
    const provider = new ComposioFixture();
    const { port } = await fixture(t, provider.handle, issuer);
    // Inject only DNS and transport. The real issuer, TLS checks and protocol handlers still run.
    const resolveHost = async (host) => {
      assert.equal(host, "connections.example.com");
      return [{ address: "93.184.216.34", family: 4 }];
    };
    function localFetch(target, init = {}) {
      const url = new URL(target);
      assert.equal(url.origin, issuer);
      const headers = new Headers(init.headers);
      headers.set("host", url.host);
      return new Promise((done, fail) => {
        const req = request(
          {
            hostname: "127.0.0.1",
            servername: url.hostname,
            port,
            path: url.pathname + url.search,
            headers: Object.fromEntries(headers),
            method: init.method ?? "GET",
            signal: init.signal,
          },
          (res) => {
            const chunks = [];
            res.on("data", (chunk) => chunks.push(chunk));
            res.on("error", fail);
            res.on("end", () => {
              const headers = new Headers();
              for (const [key, values] of Object.entries(res.headersDistinct))
                for (const value of values) headers.append(key, value);
              done(
                new Response(chunks.length ? Buffer.concat(chunks) : null, {
                  status: res.statusCode,
                  headers,
                }),
              );
            });
          },
        );
        req.on("error", fail);
        req.end(init.body?.toString());
      });
    }
    const preview = await inspectMcpUrl(resource, "Connections");
    const install = managedMcpSettings(
      publishedPluginId(preview),
      preview.mcpServers[0],
    );
    assert.equal(install.url, resource);
    const observed = await discoverMcpAuthorization(
      resource,
      undefined,
      undefined,
      { resolveHost, fetchMetadata: localFetch },
    );
    assert.equal(observed.issuer, issuer);
    assert.equal(observed.resource, resource);
    assert.equal(observed.authorizationResponseIssParameterSupported, true);
    assert.deepEqual(observed.requestedScopes, ["connections.read"]);
    const client = {
      ...observed,
      redirectUri,
      scopes: observed.requestedScopes,
      clientId,
      tokenEndpointAuthMethod: "client_secret_basic",
      authorizationParameters: {},
    };
    const browser = startBrowserAuthorization(client);
    const start = await localFetch(browser.authorizationUrl);
    const cookie = start.headers.getSetCookie()[0].split(";")[0];
    const callback = await consent(location(start));
    const result = location(
      await localFetch(callback, { headers: { cookie } }),
    );
    assert.equal(result.searchParams.get("iss"), issuer);
    assert.equal(result.searchParams.get("state"), browser.state);
    const tokenFetch = (init) => localFetch(client.tokenUrl, init);
    const grant = await exchangeAuthorizationCode(
      client,
      browser.pkceVerifier,
      result.searchParams.get("code"),
      clientSecret,
      AbortSignal.timeout(10000),
      tokenFetch,
    );
    assert.deepEqual(grant.grantedScopes, client.scopes);
    const options = { fetch: localFetch, resolveHost };
    await assert.rejects(listMcpToolNames(resource, null, undefined, options));
    const tools = await listMcpToolNames(
      resource,
      grant.accessToken,
      undefined,
      options,
    );
    assert.deepEqual(
      [...deployableManagedMcpToolNames(install, [...tools])].sort(),
      [
        "connections_call",
        "connections_describe",
        "connections_receipt",
        "connections_search",
      ],
    );
    const template = {
      mode: "mcp_discovery",
      templateId: "sample",
      mcp: { resource, serverUrl: resource },
      destinations: [install.endpoint],
    };
    const source = {
      ownerCapability: "token_service",
      type: "oauth2-refresh-token",
      state: "ready",
      connectionTemplateId: "sample",
      consent: {
        kind: "connection_template",
        grantedScopes: grant.grantedScopes,
        requestedScopes: client.scopes,
      },
    };
    assert.equal(managedMcpSlotAcceptsSource(install, source, template), true);
    const next = await refreshPinnedOAuthGrant(
      { ...client, ...grant },
      AbortSignal.timeout(10000),
      clientSecret,
      tokenFetch,
    );
    assert.deepEqual(
      await listMcpToolNames(resource, next.accessToken, undefined, options),
      tools,
    );
    const revoked = await localFetch(client.revocationUrl, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        authorization:
          "Basic " +
          Buffer.from(clientId + ":" + clientSecret).toString("base64"),
      },
      body: new URLSearchParams({ token: next.refreshToken }),
    });
    assert.equal(revoked.status, 200);
    await assert.rejects(
      listMcpToolNames(resource, next.accessToken, undefined, options),
    );
  },
);
