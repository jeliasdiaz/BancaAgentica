import { createDemoApi } from "@/server/demo-api";
import { getServices } from "@/services";

// Resets this browser's demo account. The shared one only with Authorization: Bearer <CRON_SECRET>.
const api = createDemoApi(getServices());

export const POST = api.resetDemo;
