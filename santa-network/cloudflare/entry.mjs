// worker.js is the unchanged site module, supplied by the Worker deployment.
import site from "./worker.js";
import { withPreviews } from "./previews.mjs";
export * from "./worker.js";
export default withPreviews(site);
