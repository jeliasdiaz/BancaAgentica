import type { NextRequest } from "next/server";
import { createDemoApi } from "@/server/demo-api";
import { getServices } from "@/services";

// DELETE: disconnect an agent of this account (its token stops working right away).
const api = createDemoApi(getServices());

export async function DELETE(req: NextRequest, ctx: RouteContext<"/api/connections/[id]">) {
  const { id } = await ctx.params;
  return api.revokeConnection(req, id);
}
