import { createDemoApi } from "@/server/demo-api";
import { getServices } from "@/services";

// POST: OWNER_KEY -> cookie of the shared account's owner. DELETE: forget this browser's cookie.
const api = createDemoApi(getServices());

export const POST = api.enterAsOwner;
export const DELETE = api.leave;
