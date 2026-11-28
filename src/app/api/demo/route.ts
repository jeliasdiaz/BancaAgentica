import { createDemoApi } from "@/server/demo-api";
import { getServices } from "@/services";

// POST: a new demo account with its signed cookie. GET: which account this browser sees.
const api = createDemoApi(getServices());

export const POST = api.createDemo;
export const GET = api.currentDemo;
