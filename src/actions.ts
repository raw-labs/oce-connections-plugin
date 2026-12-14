import { z } from "zod";
import type { Action } from "./contracts.js";
import type { ComposioCatalog } from "./catalog.js";
import { HttpError } from "./http.js";
import { actionId, writeScope } from "./resources.js";
import type { Queue } from "./queue.js";
import { canonicalJson, parseJson } from "./shared/json.js";
import {
  digest,
  type Completion,
  type Grant,
  type Receipt,
  type Store,
} from "./store.js";
import type { ConnectorProvider } from "./types/provider.js";

const cursor = z
  .string()
  .regex(/^\d{1,9}$/)
  .optional();
export const searchQuery = z.strictObject({
  query: z.string().max(500).optional(),
  cursor,
  limit: z.number().int().min(1).max(25).optional(),
});
export const describeQuery = z.strictObject({ actionId });
const requestId = z.uuid();
export const receiptQuery = z.strictObject({ requestId, cursor });
export const callSchema = z.strictObject({
  actionId,
  version: z
    .string()
    .min(1)
    .max(200)
    .refine((value) => value !== "latest"),
  requestId,
  arguments: z.record(z.string(), z.unknown()),
});
export type Access = {
  grant: Grant;
  revalidate: () => Promise<Grant>;
};
export function canWrite(grant: Grant) {
  return (
    grant.scope.split(" ").includes(writeScope) &&
    grant.resource.writeActions.length > 0
  );
}

function actionTool(grant: Grant, id: string) {
  if (grant.resource.readActions.includes(id)) return "connections_call";
  if (canWrite(grant) && grant.resource.writeActions.includes(id))
    return "connections_write";
}

const maximumBody = 128 * 1024;
const pageSize = 8192;

export class Actions {
  constructor(
    private readonly store: Store,
    private readonly queue: Queue,
    private readonly catalog: ComposioCatalog,
    private readonly provider: ConnectorProvider,
  ) {}

  async search(
    { grant, revalidate }: Access,
    input: z.infer<typeof searchQuery>,
  ) {
    const signal = AbortSignal.timeout(30_000);
    await this.requireActive(grant, signal);
    const actions = await this.catalog.actions(
      grant.resource.connectorId,
      signal,
    );
    const words = (input.query ?? "").trim().toLowerCase().split(/\s+/);
    const matching = actions.filter(
      ({ name, description, id }) =>
        actionTool(grant, id) &&
        words.every((word) =>
          `${name} ${description} ${id}`.toLowerCase().includes(word),
        ),
    );
    const start = Number(input.cursor ?? 0);
    const end = start + (input.limit ?? 10);
    const items = matching
      .slice(start, end)
      .map(({ inputSchema: _input, outputSchema: _output, ...action }) => ({
        ...action,
        tool: actionTool(grant, action.id),
        description: action.description.slice(0, 500),
      }));
    await revalidate();
    return {
      connector: grant.resource.connectorId,
      items,
      nextCursor: end < matching.length ? String(end) : null,
    };
  }

  async describe(
    { grant, revalidate }: Access,
    { actionId }: z.infer<typeof describeQuery>,
  ) {
    const tool = actionTool(grant, actionId);
    if (!tool) throw new HttpError(404, "action_unavailable");
    const action = this.catalogAction(grant, actionId);
    await this.requireActive(grant, AbortSignal.timeout(30_000));
    await revalidate();
    return { action, tool };
  }

  async call(
    { grant, revalidate }: Access,
    input: z.infer<typeof callSchema>,
    tool: "connections_call" | "connections_write",
  ) {
    if (actionTool(grant, input.actionId) !== tool)
      throw new HttpError(404, "action_unavailable");
    const args = parseJson(input.arguments, {
      maximumDepth: 80,
      maximumBytes: maximumBody,
      plainObjectsOnly: true,
      invalid: () => {
        throw new HttpError(400, "invalid_arguments");
      },
    });
    if (!args || typeof args !== "object" || Array.isArray(args))
      throw new HttpError(400, "invalid_arguments");
    const { actionId, version } = input;
    const requestId = input.requestId.toLowerCase();
    const requestHash = digest(
      canonicalJson({ actionId, version, arguments: args }),
    );
    const receipt = await this.queue.run(grant.id, async () => {
      await revalidate();
      const existing = this.store.receipt(grant.id, requestId);
      if (existing) {
        if (existing.requestHash !== requestHash)
          throw new HttpError(409, "request_id_conflict");
        return existing;
      }
      const action = this.catalogAction(grant, actionId);
      if (action.version !== version)
        throw new HttpError(409, "action_version_changed");
      await this.requireActive(grant, AbortSignal.timeout(30_000));

      // Authority is checked again after provider I/O and before the durable claim.
      this.store.pruneResults();
      await revalidate();
      const dispatch = { actionId, requestId, version, requestHash };
      if (!this.store.claimDispatch(grant.id, dispatch))
        throw new HttpError(401, "invalid_token");
      let completion: Completion;
      try {
        const response = await this.provider.execute(
          { binding: grant.binding, actionId, version, arguments: args },
          AbortSignal.timeout(30_000),
        );
        if (response.status === "succeeded") {
          completion = {
            status: "succeeded",
            detail:
              response.result.kind === "unavailable"
                ? "result_unavailable"
                : null,
            result:
              response.result.kind === "inline"
                ? JSON.stringify(response.result.data)
                : null,
          };
        } else {
          completion = {
            status: response.status,
            detail: response.failure.code,
            result: null,
          };
        }
      } catch {
        completion = {
          status: "outcome_unknown",
          detail: "dispatch_unconfirmed",
          result: null,
        };
      }
      this.store.finishDispatch(grant.id, requestId, completion);
      return { ...dispatch, ...completion };
    });
    await revalidate();
    return presentReceipt(receipt);
  }

  async receipt(
    { grant, revalidate }: Access,
    input: z.infer<typeof receiptQuery>,
  ) {
    await revalidate();
    const receipt = this.store.receipt(grant.id, input.requestId.toLowerCase());
    if (!receipt) throw new HttpError(404, "receipt_unavailable");
    return presentReceipt(
      receipt,
      input.cursor === undefined ? undefined : Number(input.cursor),
    );
  }

  private catalogAction(grant: Grant, id: string): Action {
    const actions = this.catalog.cachedActions(grant.resource.connectorId);
    if (!actions) throw new HttpError(409, "catalog_refresh_required");
    const action = actions.find((item) => item.id === id);
    if (!action) throw new HttpError(404, "action_unavailable");
    return action;
  }

  private async requireActive(grant: Grant, signal: AbortSignal) {
    const account = await this.provider.inspectAccount(grant.binding, signal);
    if (account?.state !== "active")
      throw new HttpError(409, "account_unavailable");
  }
}

function presentReceipt(receipt: Receipt, cursor?: number) {
  const { requestId, actionId, version, status, detail, result } = receipt;
  const metadata = { requestId, actionId, version, status, detail };
  if (cursor !== undefined) {
    if (
      result === null ||
      cursor >= result.length ||
      isLowSurrogate(result.charCodeAt(cursor))
    )
      throw new HttpError(400, "invalid_result_cursor");
    const end = Math.min(cursor + pageSize, result.length);
    const next = isLowSurrogate(result.charCodeAt(end)) ? end - 1 : end;
    const text = result.slice(cursor, next);
    return {
      ...metadata,
      result: {
        kind: "page",
        text,
        nextCursor: next < result.length ? String(next) : null,
      },
    };
  }
  if (result === null) return { ...metadata, result: null };
  if (result.length > pageSize)
    return { ...metadata, result: { kind: "paged", nextCursor: "0" } };
  const data: unknown = JSON.parse(result);
  return { ...metadata, result: { kind: "inline", data } };
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}
