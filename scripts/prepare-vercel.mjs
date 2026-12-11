import fs from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const built = path.join(root, "dist", "public");
const publicDir = path.join(root, "public");
await fs.rm(publicDir, { recursive: true, force: true });
await fs.mkdir(publicDir, { recursive: true });
for (const entry of await fs.readdir(built, { withFileTypes: true })) {
  if (entry.name === "index.html") continue;
  await fs.cp(path.join(built, entry.name), path.join(publicDir, entry.name), { recursive: true });
}
console.log("Vercel CDN assets copied to public/; HTML template remains in dist/public/index.html for Express.");
