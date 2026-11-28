import { createDemoApi } from "@/server/demo-api";
import { getServices } from "@/services";

// GET: connected agents of this account. POST: a new token, shown once, with the MCP URL.
const api = createDemoApi(getServices());

export const GET = api.listConnections;
export const POST = api.createConnection;
