import { createMandateMcpHandler } from "@/mcp/server";
import { getServices } from "@/services";

// Same MCP server as /api/mcp, with the token in the path: <deploy>/api/mcp/<token>.
// For clients that cannot send Authorization, like Claude.ai custom connectors ("No sign-in").
// The verification reads the token from the URL; the request goes to the handler as it came.
const handler = createMandateMcpHandler(getServices(), { tokenFrom: "path" });

export { handler as GET, handler as POST, handler as DELETE };
