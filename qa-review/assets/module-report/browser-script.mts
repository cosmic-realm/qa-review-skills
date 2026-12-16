import fs from 'node:fs';
import ts from 'typescript';

/** Turns a TypeScript file for the browser into the JavaScript that a page can run. */
export function browserScript(file: string): string {
  const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    fileName: file,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None, removeComments: true },
  });
  return outputText;
}
