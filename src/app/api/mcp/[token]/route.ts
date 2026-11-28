import { createMandateMcpHandler, withPathToken } from "@/mcp/server";
import { getServices } from "@/services";

// Same MCP server as /api/mcp, with the token in the path: <deploy>/api/mcp/<token>.
// For clients that cannot send Authorization, like Claude.ai custom connectors ("No sign-in").
const handle = withPathToken(createMandateMcpHandler(getServices()));

async function route(req: Request, ctx: RouteContext<"/api/mcp/[token]">) {
  const { token } = await ctx.params;
  return handle(req, token);
}

export { route as GET, route as POST, route as DELETE };
