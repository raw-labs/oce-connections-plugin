import type { IncomingMessage, ServerResponse } from "node:http";
import { NodeStreamableHTTPServerTransport } from "@modelcontextprotocol/node";
import { McpServer, type CallToolResult } from "@modelcontextprotocol/server";
import manifest from "../package.json" with { type: "json" };
import {
  type Access,
  type Actions,
  callSchema,
  canWrite,
  describeQuery,
  receiptQuery,
  searchQuery,
} from "./actions.js";
import { HttpError } from "./http.js";
import { ConnectorProviderError } from "./types/provider.js";

async function result(
  work: () => Promise<Record<string, unknown>>,
): Promise<CallToolResult> {
  try {
    const data = await work();
    const isError =
      data.status === "rejected" || data.status === "outcome_unknown";
    return {
      content: [{ type: "text", text: JSON.stringify(data) }],
      structuredContent: data,
      isError,
    };
  } catch (error) {
    let code = "server_error";
    if (error instanceof HttpError) code = error.code;
    if (error instanceof ConnectorProviderError) code = "provider_unavailable";
    return { isError: true, content: [{ type: "text", text: code }] };
  }
}

export async function serveMcp(
  request: IncomingMessage,
  response: ServerResponse,
  actions: Actions,
  access: Access,
) {
  // Per-request registration keeps tool visibility and execution on the same grant.
  const server = new McpServer(
    { name: "oce-connections", version: manifest.version },
    { supportedProtocolVersions: ["2025-11-25", "2025-06-18", "2025-03-26"] },
  );
  const read = { readOnlyHint: true };
  server.registerTool(
    "connections_search",
    {
      description: `Find approved ${access.grant.resource.connectorId} actions. Search first, then describe an action. Pass nextCursor as cursor to continue.`,
      inputSchema: searchQuery,
      annotations: read,
    },
    (input) => result(() => actions.search(access, input)),
  );
  server.registerTool(
    "connections_describe",
    {
      description:
        "Get the action schema, exact version and execution tool. Search again on catalog_refresh_required.",
      inputSchema: describeQuery,
      annotations: read,
    },
    (input) => result(() => actions.describe(access, input)),
  );
  const execution =
    "Use the described version, arguments object and a new UUID requestId. For an uncertain outcome check the receipt with that UUID before doing anything else.";
  server.registerTool(
    "connections_call",
    {
      description: "Run an approved read action. " + execution,
      inputSchema: callSchema,
      annotations: read,
    },
    (input) => result(() => actions.call(access, input, "connections_call")),
  );
  if (canWrite(access.grant)) {
    server.registerTool(
      "connections_write",
      {
        description:
          "Run an approved action that can change external data. " + execution,
        inputSchema: callSchema,
        annotations: { readOnlyHint: false, destructiveHint: true },
      },
      (input) => result(() => actions.call(access, input, "connections_write")),
    );
  }
  server.registerTool(
    "connections_receipt",
    {
      description:
        "Look up a requestId on this account. For paged results concatenate text pages using nextCursor until null, then parse JSON. Never replay an uncertain mutation.",
      inputSchema: receiptQuery,
      annotations: read,
    },
    (input) => result(() => actions.receipt(access, input)),
  );

  const transport = new NodeStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
    maxRequestBodySize: 160 * 1024,
  });
  response.once("close", () => {
    void server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(request, response);
}
