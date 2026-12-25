import { handleCheckout } from "../_shared/checkout.ts";

Deno.serve((req) => handleCheckout(req, Deno.env.toObject(), fetch));
