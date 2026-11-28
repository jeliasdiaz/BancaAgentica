import { servicesContract } from "./contract-suite";
import { createFakeServices } from "./fake";

servicesContract("fake services", async (options) => createFakeServices(options));
