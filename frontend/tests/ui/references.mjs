// Render only the relevant protected references. Block every remote request.
import { chromium } from "@playwright/test";
import { readdir, readFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = fileURLToPath(new URL("../../../", import.meta.url));
const dir = path.join(root, "design/screens");
const reflection = process.argv.includes("--reflection");
const planning = process.argv.includes("--planning");
const setup = process.argv.includes("--setup");
const daily = process.argv.includes("--daily");
const output = path.join(root, reflection ? "tmp/phase05/references" : planning ? "tmp/phase05a/references" : setup ? "tmp/phase04d/references" : daily ? "tmp/phase04c/references" : "tmp/phase04a/references");
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
  await page.route(/^https?:/, route => route.abort());
  const fonts = await Promise.all(["Fredoka", "PlusJakartaSans"].map(async name =>
    "@font-face{font-family:'" + (name === "Fredoka" ? name : "Plus Jakarta Sans") +
    "';font-weight:300 700;src:url(data:font/ttf;base64," +
    (await readFile(path.join(root, "frontend/assets/fonts/" + name + "-Variable.ttf"))).toString("base64") + ")}"));
  for (const id of reflection ? ["15a","15b","16a","16b","17a","17b","22a","22b","23a","23b","24a","24b","25a","25b"] : planning ? ["11a","11b","12a","12b","13a","13b","14a","14b","20a","20b","21a","21b"] : setup ? ["04a", "04b", "05a", "05b", "06a", "06b"] : daily ? ["07a", "07b", "08a", "08b", "08c", "09a", "09b", "09c", "09d", "09e", "10a", "10b"] : ["02a", "02b", "03a", "03b", "07a", "18a", "18b", "19a", "19b"]) {
    const name = (await readdir(dir)).find(file => file.startsWith(id));
    await page.setContent(await readFile(path.join(dir, name), "utf8"));
    await page.addStyleTag({ content: fonts.join("") });
    await page.evaluate(() => document.fonts.ready);
    await page.locator(".phone").screenshot({ path: path.join(output, id + ".png") });
  }
} finally {
  await browser.close();
}
