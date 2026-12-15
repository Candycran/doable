// Use the locked TypeScript formatter; no additional formatting dependency.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "../frontend/node_modules/typescript/lib/typescript.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const files = ["frontend/tests/domain.test.ts", "frontend/tests/sync.test.ts", "frontend/tests/server-state.test.ts"];
for (const dir of ["frontend/app", "frontend/src/ui"]) {
  files.push(...fs.readdirSync(path.join(root, dir)).filter(name => /\.tsx?$/.test(name)).map(name => dir + "/" + name));
}
files.push(...fs.readdirSync(path.join(root, "frontend/src/domain"))
  .filter(name => name.endsWith(".ts")).map(name => `frontend/src/domain/${name}`));
files.push(...fs.readdirSync(path.join(root, "frontend/src/sync"))
  .filter(name => name.endsWith(".ts")).map(name => `frontend/src/sync/${name}`));
files.push(...fs.readdirSync(path.join(root, "frontend/src/vault"))
  .filter(name => name.endsWith(".ts")).map(name => `frontend/src/vault/${name}`), "frontend/tests/vault/entry.ts");
let differences = 0;
for (const relative of files) {
  const name = path.join(root, relative);
  const original = fs.readFileSync(name, "utf8");
  const host = {
    getScriptFileNames: () => [name],
    getScriptVersion: () => "1",
    getScriptSnapshot: (file) => fs.existsSync(file)
      ? ts.ScriptSnapshot.fromString(fs.readFileSync(file, "utf8")) : undefined,
    getCurrentDirectory: () => root,
    getCompilationSettings: () => ({}),
    getDefaultLibFileName: (options) => ts.getDefaultLibFilePath(options),
    fileExists: ts.sys.fileExists,
    readFile: ts.sys.readFile,
    readDirectory: ts.sys.readDirectory,
  };
  const service = ts.createLanguageService(host);
  const edits = service.getFormattingEditsForDocument(name, {
    indentSize: 2, tabSize: 2, newLineCharacter: "\n", convertTabsToSpaces: true,
    indentStyle: ts.IndentStyle.Smart,
    insertSpaceAfterCommaDelimiter: true,
    insertSpaceAfterSemicolonInForStatements: true,
    insertSpaceBeforeAndAfterBinaryOperators: true,
    insertSpaceAfterKeywordsInControlFlowStatements: true,
    insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces: true,
    semicolons: ts.SemicolonPreference.Insert,
  });
  let formatted = original;
  for (const edit of edits.sort((a, b) => b.span.start - a.span.start)) {
    formatted = formatted.slice(0, edit.span.start) + edit.newText
      + formatted.slice(edit.span.start + edit.span.length);
  }
  service.dispose();
  if (formatted !== original) {
    differences++;
    if (process.argv.includes("--write")) fs.writeFileSync(name, formatted);
    else console.error(`Formatting required: ${relative}`);
  }
}
console.log(`Checked ${files.length} TypeScript files; ${differences} formatting differences.`);
if (differences && !process.argv.includes("--write")) process.exitCode = 1;
