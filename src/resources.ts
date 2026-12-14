import { z } from "zod";
import protocol from "../assets/oauth.json" with { type: "json" };

export const actionId = z.string().regex(/^[A-Z][A-Z0-9_]{1,255}$/);
export const endpoint = z.url().refine((value) => {
  const url = new URL(value);
  return (
    value === url.origin + url.pathname &&
    url.protocol === "https:" &&
    /^\/mcp(?:\/[a-z0-9_-]{1,64})?$/.test(url.pathname)
  );
});
export const resourceSchema = z
  .strictObject({
    url: endpoint,
    connectorId: z.string().regex(/^[a-z0-9_]{1,80}$/),
    readActions: z.array(actionId).min(1),
    writeActions: z.array(actionId).default([]),
  })
  .refine((resource) => {
    const all = [...resource.readActions, ...resource.writeActions];
    return new Set(all).size === all.length;
  }, "List each approved action once.");
export type Resource = z.infer<typeof resourceSchema>;

export const readScope = protocol.scope;
export const writeScope = protocol.writeScope;
export const grantScope = z.enum([
  readScope,
  `${readScope} ${writeScope}`,
  `${writeScope} ${readScope}`,
]);

export function scopes(resource: Resource) {
  return resource.writeActions.length ? [readScope, writeScope] : [readScope];
}

export function allowsScope(resource: Resource, scope: string) {
  return (
    scope === readScope ||
    (resource.writeActions.length > 0 && grantScope.safeParse(scope).success)
  );
}
