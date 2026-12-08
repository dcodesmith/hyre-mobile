import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const exact = join(projectRoot, specifier.slice(2));
    if (existsSync(exact)) {
      return nextResolve(pathToFileURL(exact).href, context);
    }
    const candidate = join(projectRoot, `${specifier.slice(2)}.ts`);
    if (existsSync(candidate)) {
      return nextResolve(pathToFileURL(candidate).href, context);
    }
  }

  if (
    (specifier.startsWith("./") || specifier.startsWith("../")) &&
    !specifier.endsWith(".ts") &&
    !specifier.endsWith(".js") &&
    !specifier.endsWith(".mjs") &&
    !specifier.endsWith(".json")
  ) {
    const parentPath = fileURLToPath(context.parentURL);
    const candidate = join(dirname(parentPath), `${specifier}.ts`);
    if (existsSync(candidate)) {
      return nextResolve(pathToFileURL(candidate).href, context);
    }
  }

  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.startsWith("file://") && new URL(url).pathname.endsWith(".json")) {
    return {
      format: "module",
      shortCircuit: true,
      source: `export default ${readFileSync(new URL(url), "utf8")};`,
    };
  }
  return nextLoad(url, context);
}
