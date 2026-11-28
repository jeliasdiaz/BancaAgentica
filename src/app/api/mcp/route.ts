import { createMandateMcpHandler } from "@/mcp/server";
import { getServices } from "@/services";

// MCP endpoint (Streamable HTTP). Clients connect to <deploy>/api/mcp with
// Authorization: Bearer <token>. See docs/arquitectura.md §7.
const handler = createMandateMcpHandler(getServices());

export { handler as GET, handler as POST, handler as DELETE };
