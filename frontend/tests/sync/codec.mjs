// Compare hot byte conversion and parsing using the same synthetic 240 KiB payload.
import { webkit } from "playwright";
import { build } from "esbuild";
const result = await build({ entryPoints: ["frontend/src/vault/format.ts"], bundle: true,
  write: false, globalName: "format", platform: "browser" });
const browser = await webkit.launch({ timeout: 20000 });
try {
  const page = await browser.newPage();
  await page.addScriptTag({ content: result.outputFiles[0].text });
  console.log(await page.evaluate(() => {
    const text = JSON.stringify({ text: "x".repeat(240 * 1024) });
    const bytes = new TextEncoder().encode(text), encoded = format.hex(bytes);
    const sample = fn => {
      const start = performance.now();
      for (let i = 0; i < 12; i++) if (!fn()) throw Error("bad value");
      return performance.now() - start;
    };
    return { samples: 12, hex: sample(() => format.hex(bytes).length),
      unhex: sample(() => format.unhex(encoded).length),
      decodeJSON: sample(() => JSON.parse(new TextDecoder().decode(bytes)).text.length) };
  }));
} finally { await browser.close(); }
