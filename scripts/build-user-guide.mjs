// Regenerates docs/USER-GUIDE.md from src/Pages/helpContent.js.
import { writeFileSync } from "node:fs";
import { guideToMarkdown } from "../src/Pages/helpContent.js";

writeFileSync(new URL("../docs/USER-GUIDE.md", import.meta.url), `${guideToMarkdown()}\n`);
console.log("Wrote docs/USER-GUIDE.md");
