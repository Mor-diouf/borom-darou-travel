import { handleNotifications } from "../_shared/notifications.ts";

Deno.serve((req) =>
  handleNotifications(req, Deno.env.toObject(), fetch, (travail) => EdgeRuntime.waitUntil(travail)),
);
