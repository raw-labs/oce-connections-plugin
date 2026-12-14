import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { z } from "zod";
import { ComposioFixture } from "./helpers/composio.js";
import {
  apiKey,
  clientSecret,
  enroll,
  fixture,
  readTokens,
  revoke,
  tokenRequest,
} from "./helpers/https.js";

const version = "20261112_00";
const read = "GITHUB_READ_ACCOUNT";
const write = "GITHUB_CREATE_ISSUE";
const commonTools = [
  "connections_search",
  "connections_describe",
  "connections_call",
  "connections_receipt",
];
const call = (
  actionId: string,
  requestId = randomUUID(),
  args: object = {},
) => ({
  actionId,
  version,
  requestId,
  arguments: args,
});

async function connect(url: string, token: string) {
  const client = new Client({
    name: "Connections integration",
    version: "1.0.0",
  });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(url), {
      requestInit: { headers: { authorization: "Bearer " + token } },
    }),
  );
  return client;
}

async function invoke(
  client: Client,
  name: string,
  args: Record<string, unknown> = {},
  expectError = false,
) {
  const result = await client.callTool({ name, arguments: args });
  assert.equal(result.isError === true, expectError);
  return result.structuredContent ?? result.content;
}

function rpc(
  url: string,
  token: string | undefined,
  name: string,
  args: object,
) {
  return fetch(url, {
    method: "POST",
    headers: {
      ...(token && { authorization: "Bearer " + token }),
      accept: "application/json, text/event-stream",
      "content-type": "application/json",
      "mcp-protocol-version": "2025-11-25",
    },
    signal: AbortSignal.timeout(7000),
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name, arguments: args },
    }),
  });
}

await test(
  "remote MCP isolates two GitHub accounts and Slack, exact resources, scopes, renewal and receipts",
  { timeout: 25000 },
  async (t) => {
    const provider = new ComposioFixture();
    const service = await fixture(t, provider.handle);
    const { origin } = service;
    const github = origin + "/mcp/github";
    const slack = origin + "/mcp/slack";
    const work = await enroll(origin, "github", true);
    const personal = await enroll(origin, "github");
    const chat = await enroll(origin, "slack");
    assert.equal(
      new Set([...provider.accounts.values()].map((account) => account.user_id))
        .size,
      3,
    );
    assert.equal(work.scope, "connections.read connections.write");
    for (const token of [undefined, work.refresh_token, chat.access_token]) {
      const denied = await rpc(github, token, "connections_search", {});
      assert.equal(denied.status, 401);
      assert.match(
        denied.headers.get("www-authenticate") ?? "",
        /resource_metadata=/,
      );
    }
    assert.equal(
      (
        await rpc(
          github + "?connector=slack",
          work.access_token,
          "connections_search",
          {},
        )
      ).status,
      404,
    );
    assert.equal((await fetch(origin + "/v1/actions")).status, 404);
    assert.equal(
      (await fetch(github, { headers: { origin: "https://other.example" } }))
        .status,
      403,
    );
    const requestId = randomUUID();
    const clients = [];
    const secrets = [apiKey, clientSecret];
    for (const [index, tokens] of [work, personal, chat].entries()) {
      const resource = index === 2 ? slack : github;
      const actionId = index === 2 ? "SLACK_READ_ACCOUNT" : read;
      const client = await connect(resource, tokens.access_token);
      clients.push(client);
      t.after(() => client.close());
      secrets.push(tokens.access_token, tokens.refresh_token);
      const { tools } = await client.listTools();
      assert.deepEqual(
        tools.map((tool) => tool.name).sort(),
        [...commonTools, ...(index === 0 ? ["connections_write"] : [])].sort(),
      );
      const data = await invoke(client, "connections_search", {});
      const actions = z
        .object({
          items: z.array(z.object({ id: z.string(), tool: z.string() })),
        })
        .parse(data).items;
      assert.equal(actions.length, index === 0 ? 3 : 2);
      assert.equal(
        actions.some(
          (item) => item.id === write && item.tool === "connections_write",
        ),
        index === 0,
      );
      assert.equal(
        actions.some((item) => item.id.endsWith("_FORBIDDEN")),
        false,
      );
      const description = await invoke(client, "connections_describe", {
        actionId,
      });
      assert.equal(
        z
          .object({ action: z.object({ version: z.string() }) })
          .parse(description).action.version,
        version,
      );
      if (index !== 0)
        await invoke(client, "connections_receipt", { requestId }, true);
      const sent = await invoke(
        client,
        "connections_call",
        call(actionId, requestId),
      );
      assert.deepEqual(
        z.object({ result: z.object({ data: z.unknown() }) }).parse(sent).result
          .data,
        { account: "account-" + (index + 1), result: null },
      );
    }
    const [first, second, third] = clients;
    assert.ok(first && second && third);
    assert.equal(provider.executions.length, 3);
    const deniedWrite = await rpc(
      github,
      personal.access_token,
      "connections_write",
      call(write),
    );
    assert.match(await deniedWrite.text(), /"isError":true|"error":/);
    await invoke(second, "connections_call", call(write), true);
    await invoke(first, "connections_call", call(write), true);
    await invoke(first, "connections_write", call(read), true);
    await invoke(
      first,
      "connections_describe",
      { actionId: "GITHUB_FORBIDDEN" },
      true,
    );
    await invoke(third, "connections_call", call(read), true);
    await invoke(
      first,
      "connections_call",
      { ...call(read), version: "stale" },
      true,
    );
    for (const override of [
      "connected_account_id",
      "user_id",
      "toolkit",
      "upstreamUrl",
      "credential",
    ]) {
      const response = await rpc(
        github,
        work.access_token,
        "connections_call",
        { ...call(read), [override]: "forbidden" },
      );
      assert.match(await response.text(), /"isError":true|"error":/);
    }
    assert.equal(provider.executions.length, 3);
    const mutation = call(write);
    const results = await Promise.all([
      invoke(first, "connections_write", mutation),
      invoke(first, "connections_write", {
        ...mutation,
        requestId: mutation.requestId.toUpperCase(),
      }),
    ]);
    assert.deepEqual(results[0], results[1]);
    assert.equal(provider.executions.length, 4);
    await invoke(
      first,
      "connections_write",
      { ...mutation, arguments: { changed: true } },
      true,
    );
    const reflected = JSON.stringify(
      await invoke(
        first,
        "connections_call",
        call(read, randomUUID(), { mode: "reflect" }),
      ),
    );
    assert.ok(!reflected.includes(apiKey));
    assert.match(reflected, /result_unavailable/);
    const unknown = call(write, randomUUID(), { mode: "unknown" });
    const uncertain = await invoke(first, "connections_write", unknown, true);
    assert.match(JSON.stringify(uncertain), /outcome_unknown/);
    await service.stop();
    await service.start();
    assert.deepEqual(
      await invoke(first, "connections_write", unknown, true),
      uncertain,
    );
    assert.equal(provider.executions.length, 6);
    const refresh = {
      grant_type: "refresh_token",
      refresh_token: work.refresh_token,
      resource: github,
      scope: work.scope,
    };
    const renewed = await readTokens(await tokenRequest(origin, refresh));
    assert.equal(renewed.scope, work.scope);
    assert.equal((await tokenRequest(origin, refresh)).status, 400);
    secrets.push(renewed.access_token, renewed.refresh_token);
    const fresh = await connect(github, renewed.access_token);
    t.after(() => fresh.close());
    assert.match(
      JSON.stringify(await invoke(fresh, "connections_receipt", { requestId })),
      /account-1/,
    );
    assert.equal((await revoke(origin, work.refresh_token)).status, 200);
    for (const token of [work.access_token, renewed.access_token])
      assert.equal(
        (await rpc(github, token, "connections_search", {})).status,
        401,
      );
    assert.equal(
      (
        await tokenRequest(origin, {
          ...refresh,
          refresh_token: renewed.refresh_token,
        })
      ).status,
      400,
    );
    assert.match(
      JSON.stringify(
        await invoke(second, "connections_receipt", { requestId }),
      ),
      /account-2/,
    );
    assert.match(
      JSON.stringify(await invoke(third, "connections_receipt", { requestId })),
      /account-3/,
    );
    for (const secret of secrets)
      assert.equal(service.logs.join("").includes(secret), false);
  },
);

await test(
  "MCP pages Unicode results, recovers interrupted writes, and refuses queued work after revocation",
  { timeout: 25000 },
  async (t) => {
    const provider = new ComposioFixture();
    const service = await fixture(t, provider.handle);
    const { origin } = service;
    const github = origin + "/mcp/github";
    const { access_token: token, refresh_token } = await enroll(
      origin,
      "github",
      true,
    );
    const client = await connect(github, token);
    t.after(() => client.close());
    await invoke(client, "connections_search");
    const prefix = '{"account":"account-1","result":"';
    const echo = "x".repeat(8191 - prefix.length) + "🦉tail";
    const large = call(read, randomUUID(), { echo });
    const recorded = await invoke(client, "connections_call", large);
    assert.match(JSON.stringify(recorded), /"kind":"paged"/);
    const page = z.object({
      result: z.object({
        kind: z.literal("page"),
        text: z.string(),
        nextCursor: z.string().nullable(),
      }),
    });
    const getPage = async (cursor: string) =>
      page.parse(
        await invoke(client, "connections_receipt", {
          requestId: large.requestId,
          cursor,
        }),
      ).result;
    const first = await getPage("0");
    assert.equal(first.nextCursor, "8191");
    const last = await getPage(first.nextCursor);
    assert.equal(last.nextCursor, null);
    assert.ok(first.text.isWellFormed() && last.text.isWellFormed());
    assert.deepEqual(JSON.parse(first.text + last.text), {
      account: "account-1",
      result: echo,
    });

    function holdDispatch() {
      const entered = Promise.withResolvers<void>();
      const resume = Promise.withResolvers<void>();
      provider.onDispatch = async () => {
        entered.resolve();
        await resume.promise;
      };
      return {
        entered: entered.promise,
        release: () => {
          provider.onDispatch = undefined;
          resume.resolve();
        },
      };
    }
    const interrupted = call(write);
    const held = holdDispatch();
    const sending = rpc(github, token, "connections_write", interrupted).catch(
      () => null,
    );
    await held.entered;
    try {
      await service.stop("SIGKILL");
      assert.equal(await sending, null);
    } finally {
      held.release();
    }
    await service.start();
    assert.match(
      JSON.stringify(
        await invoke(client, "connections_write", interrupted, true),
      ),
      /dispatch_interrupted/,
    );
    assert.equal(provider.executions.length, 2);
    await invoke(client, "connections_search");
    const active = holdDispatch();
    const dispatch = rpc(github, token, "connections_write", call(write));
    await active.entered;
    const queued = Array.from({ length: 8 }, () =>
      rpc(github, token, "connections_write", call(write)),
    );
    try {
      const overflow = await Promise.race(queued);
      assert.match(await overflow.clone().text(), /too_many_pending_requests/);
      assert.equal((await revoke(origin, refresh_token)).status, 200);
      assert.equal(
        (
          await rpc(github, token, "connections_receipt", {
            requestId: large.requestId,
          })
        ).status,
        401,
      );
    } finally {
      active.release();
    }
    const responses = await Promise.all([dispatch, ...queued]);
    const outcomes = await Promise.all(
      responses.map((response) => response.text()),
    );
    assert.equal(
      outcomes.filter((text) => text.includes("invalid_token")).length,
      8,
    );
    assert.equal(provider.executions.length, 3);
  },
);
