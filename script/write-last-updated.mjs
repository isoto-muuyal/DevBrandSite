import fs from "fs";
import path from "path";

const outFile = path.resolve(process.cwd(), "dist", "last-updated.txt");

try {
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, `${new Date().toISOString()}\n`, "utf8");
  console.log(`Wrote last-updated timestamp to ${outFile}`);
} catch (error) {
  console.error("Failed to write last-updated timestamp:", error);
  process.exit(1);
}
