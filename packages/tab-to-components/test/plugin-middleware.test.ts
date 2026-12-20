import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { CUSTOM_EDITOR_ENDPOINT } from "../src/editor.js";
import { tabToComponents } from "../src/index.js";
import type { EditorTarget } from "../src/types.js";

const PACKAGE_DIR = fileURLToPath(new URL("..", import.meta.url))
  .replace(/\\/g, "/")
  .replace(/\/+$/, "");
const SOURCE_FILE = `${PACKAGE_DIR}/src/index.ts`;
const SOURCE_MARKER = `${SOURCE_FILE}:12:3`;

type AnyFn = (...args: any[]) => any;

interface TestPlugin {
  configResolved?: AnyFn;
  configureServer?: AnyFn;
}

interface FakeLogger {
  info: ReturnType<typeof vi.fn>;
  warn: ReturnType<typeof vi.fn>;
  error: ReturnType<typeof vi.fn>;
}

interface Harness {
  targets: EditorTarget[];
  use: ReturnType<typeof vi.fn>;
  handler: AnyFn;
  logger: FakeLogger;
}

interface CallResult {
  status: number;
  body: string;
  next: boolean;
}

function fakeLogger(): FakeLogger {
  return { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
}

function resolvedConfig(logger: FakeLogger, base = "/"): never {
  return {
    root: PACKAGE_DIR,
    base,
    command: "serve",
    logger,
  } as never;
}

function fakeServer(logger: FakeLogger): {
  middlewares: { use: ReturnType<typeof vi.fn> };
  config: { logger: FakeLogger; root: string };
} {
  return {
    middlewares: { use: vi.fn() },
    config: { logger, root: PACKAGE_DIR },
  };
}

function createHarness(
  options: Parameters<typeof tabToComponents>[0] = {},
  resolved: { base?: string } = {},
): Harness {
  const targets: EditorTarget[] = [];
  const logger = fakeLogger();
  const plugin = tabToComponents({
    log: false,
    ...options,
    editor:
      options.editor ??
      ((target) => {
        targets.push(target);
      }),
  }) as unknown as TestPlugin;
  plugin.configResolved?.(resolvedConfig(logger, resolved.base));
  const server = fakeServer(logger);
  plugin.configureServer?.(server as never);
  const use = server.middlewares.use;
  const handler = use.mock.calls[0]?.[0] as AnyFn | undefined;
  if (!handler) throw new Error("editor middleware was not registered");
  return { targets, use, handler, logger };
}

function configureForLog(
  options: Parameters<typeof tabToComponents>[0] = {},
): { logger: FakeLogger; use: ReturnType<typeof vi.fn> } {
  const logger = fakeLogger();
  const plugin = tabToComponents(options) as unknown as TestPlugin;
  plugin.configResolved?.(resolvedConfig(logger));
  const server = fakeServer(logger);
  plugin.configureServer?.(server as never);
  return { logger, use: server.middlewares.use };
}

/**
 * Like {@link createHarness}, but leaves the `editor` option at its default:
 * the per-IDE actions must launch their own IDE instead of the configured
 * editor, so the harness must not inject a custom launcher.
 */
function createIdeHarness(
  options: Parameters<typeof tabToComponents>[0] = {},
): { handler: AnyFn; logger: FakeLogger } {
  const logger = fakeLogger();
  const plugin = tabToComponents({ log: false, ...options }) as unknown as TestPlugin;
  plugin.configResolved?.(resolvedConfig(logger));
  const server = fakeServer(logger);
  plugin.configureServer?.(server as never);
  const handler = server.middlewares.use.mock.calls[0]?.[0] as AnyFn | undefined;
  if (!handler) throw new Error("editor middleware was not registered");
  return { handler, logger };
}

async function invoke(
  handler: AnyFn,
  url: string,
  method = "GET",
  headers: Record<string, string> = {},
): Promise<CallResult> {
  const result: CallResult = { status: 0, body: "", next: false };
  let finish: () => void = () => {};
  const done = new Promise<void>((resolve) => {
    finish = resolve;
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`middleware did not finish for ${url}`)),
      3_000,
    );
  });

  const response = {
    statusCode: 200,
    body: "",
    writableEnded: false,
    end(chunk?: unknown) {
      if (chunk !== undefined) response.body += String(chunk);
      response.writableEnded = true;
      finish();
    },
  };

  handler.call(
    {},
    { method, url, headers },
    response,
    () => {
      result.next = true;
      finish();
    },
  );

  try {
    await Promise.race([done, timeout]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
  result.status = response.statusCode;
  result.body = response.body;
  return result;
}

function editorUrl(file: string, path = `/${CUSTOM_EDITOR_ENDPOINT}`): string {
  return `${path}?file=${encodeURIComponent(file)}`;
}

let previousLaunchEditor: string | undefined;

beforeEach(() => {
  previousLaunchEditor = process.env.LAUNCH_EDITOR;
  delete process.env.LAUNCH_EDITOR;
});

afterEach(() => {
  if (previousLaunchEditor === undefined) delete process.env.LAUNCH_EDITOR;
  else process.env.LAUNCH_EDITOR = previousLaunchEditor;
});

describe("dev server banner", () => {
  it("logs the keyboard and the dev-only hint for the default editor", () => {
    const { logger, use } = configureForLog();

    expect(use).toHaveBeenCalledTimes(1);
    expect(logger.info).toHaveBeenCalledTimes(2);
    expect(String(logger.info.mock.calls[0]?.[0])).toContain("ALT");
    expect(String(logger.info.mock.calls[0]?.[0])).toContain("dev only");
    expect(String(logger.info.mock.calls[1]?.[0])).toContain("editor: code (default)");
  });

  it("honours a custom keyboard and an explicit editor", () => {
    const { logger } = configureForLog({
      keyboard: ["ctrl", "shift"],
      editor: "cursor",
    });

    expect(String(logger.info.mock.calls[0]?.[0])).toContain("CTRL+SHIFT");
    expect(String(logger.info.mock.calls[1]?.[0])).toContain("editor: cursor");
    expect(String(logger.info.mock.calls[1]?.[0])).not.toContain("(default)");
  });

  it("describes editor: 'auto' as Vite detection and registers only a containment check", () => {
    const { logger, use } = configureForLog({ editor: "auto" });

    expect(use).toHaveBeenCalledTimes(1);
    expect(String(logger.info.mock.calls[1]?.[0])).toContain(
      "editor: auto (Vite / launch-editor detection)",
    );
  });

  it("stays quiet with log: false but still registers the endpoint", () => {
    const { logger, use } = configureForLog({ log: false });

    expect(logger.info).not.toHaveBeenCalled();
    expect(use).toHaveBeenCalledTimes(1);
  });

  it("explains that LAUNCH_EDITOR needs editor: 'auto'", () => {
    process.env.LAUNCH_EDITOR = "cursor";
    const { logger } = configureForLog();

    expect(logger.info).toHaveBeenCalledTimes(3);
    expect(String(logger.info.mock.calls[2]?.[0])).toContain("LAUNCH_EDITOR");
    expect(String(logger.info.mock.calls[2]?.[0])).toContain('editor: "auto"');
  });
});

describe("custom editor endpoint", () => {
  it("passes unrelated requests to the next middleware", async () => {
    const { handler } = createHarness();

    const result = await invoke(handler, "/src/App.tsx");

    expect(result.next).toBe(true);
    expect(result.status).toBe(200);
  });

  it("ignores request urls that are not absolute", async () => {
    const { handler } = createHarness();

    const result = await invoke(handler, "relative/path?file=x");

    expect(result.next).toBe(true);
  });

  it("does not intercept lookalike endpoint paths", async () => {
    const { handler } = createHarness();

    const result = await invoke(
      handler,
      editorUrl(SOURCE_MARKER, `/${CUSTOM_EDITOR_ENDPOINT}-extra`),
    );

    expect(result.next).toBe(true);
  });

  it("parses an absolute target from a GET request and launches the editor", async () => {
    const { handler, targets } = createHarness();

    const result = await invoke(handler, editorUrl(SOURCE_MARKER));

    expect(result.next).toBe(false);
    expect(result.status).toBe(200);
    expect(targets).toEqual([{ file: SOURCE_FILE, line: 12, column: 3 }]);
  });

  it("accepts POST requests too", async () => {
    const { handler, targets } = createHarness();

    const result = await invoke(handler, editorUrl(SOURCE_MARKER), "POST");

    expect(result.status).toBe(200);
    expect(targets).toHaveLength(1);
  });

  it("resolves project-relative targets against the Vite root", async () => {
    const { handler, targets } = createHarness();

    const result = await invoke(handler, editorUrl("src/index.ts:1:1"));

    expect(result.status).toBe(200);
    expect(targets[0]).toEqual({
      file: `${PACKAGE_DIR}/src/index.ts`,
      line: 1,
      column: 1,
    });
  });

  it("accepts extra query parameters around `file`", async () => {
    const { handler, targets } = createHarness();

    const result = await invoke(
      handler,
      `/${CUSTOM_EDITOR_ENDPOINT}?cache=0&file=${encodeURIComponent(SOURCE_MARKER)}&other=1`,
    );

    expect(result.status).toBe(200);
    expect(targets).toHaveLength(1);
  });

  it("rejects unsupported methods", async () => {
    const { handler, targets } = createHarness();

    for (const method of ["PUT", "DELETE", "PATCH", "HEAD"]) {
      const result = await invoke(handler, editorUrl(SOURCE_MARKER), method);
      expect(result.status, method).toBe(405);
      expect(result.body).toContain("method not allowed");
    }
    expect(targets).toHaveLength(0);
  });

  it("rejects requests without a file parameter", async () => {
    const { handler } = createHarness();

    const result = await invoke(handler, `/${CUSTOM_EDITOR_ENDPOINT}`);

    expect(result.status).toBe(400);
    expect(result.body).toContain("invalid `file` parameter");
  });

  it("rejects files outside the project root", async () => {
    const { handler } = createHarness();

    const result = await invoke(handler, editorUrl("D:/outside/file.tsx:1:1"));

    expect(result.status).toBe(400);
  });

  it("rejects traversal that escapes the project root", async () => {
    const { handler } = createHarness();

    const result = await invoke(handler, editorUrl("../../outside.tsx:1:1"));

    expect(result.status).toBe(400);
  });

  it("rejects targets that do not exist", async () => {
    const { handler } = createHarness();

    const result = await invoke(
      handler,
      editorUrl(`${PACKAGE_DIR}/src/does-not-exist.ts:1:1`),
    );

    expect(result.status).toBe(400);
  });

  it("rejects directories", async () => {
    const { handler } = createHarness();

    const result = await invoke(handler, editorUrl(`${PACKAGE_DIR}/src:1:1`));

    expect(result.status).toBe(400);
  });

  it("rejects missing and invalid positions", async () => {
    const { handler } = createHarness();

    for (const file of [
      SOURCE_FILE,
      `${SOURCE_FILE}:0:1`,
      `${SOURCE_FILE}:1:0`,
      `${SOURCE_FILE}:x:1`,
      `${SOURCE_FILE}:1:x`,
    ]) {
      const result = await invoke(handler, editorUrl(file));
      expect(result.status, file).toBe(400);
    }
  });

  it("strips the Vite base before matching the endpoint", async () => {
    const { handler, targets } = createHarness({}, { base: "/app/" });

    const result = await invoke(
      handler,
      editorUrl(SOURCE_MARKER, `/app/${CUSTOM_EDITOR_ENDPOINT}`),
    );

    expect(result.status).toBe(200);
    expect(targets).toHaveLength(1);
  });

  it("matches a custom editorEndpoint under the Vite base only", async () => {
    const { handler, targets } = createHarness(
      { editorEndpoint: "/custom-open" },
      { base: "/app/" },
    );

    const matched = await invoke(
      handler,
      editorUrl(SOURCE_MARKER, "/app/custom-open"),
    );
    expect(matched.status).toBe(200);

    const defaultPath = await invoke(handler, editorUrl(SOURCE_MARKER));
    expect(defaultPath.next).toBe(true);
    expect(targets).toHaveLength(1);
  });

  it("reports launcher failures through the terminal but still acknowledges the request", async () => {
    const { handler, logger } = createHarness({
      editor: () => {
        throw new Error("editor exploded");
      },
    });

    const result = await invoke(handler, editorUrl(SOURCE_MARKER));

    expect(result.status).toBe(200);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(String(logger.warn.mock.calls[0]?.[0] ?? "")).toContain(
      "editor exploded",
    );
  });

  it("awaits asynchronous custom launchers before responding", async () => {
    let resolvedLauncher = false;
    const { handler } = createHarness({
      editor: async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        resolvedLauncher = true;
      },
    });

    const result = await invoke(handler, editorUrl(SOURCE_MARKER));

    expect(result.status).toBe(200);
    expect(resolvedLauncher).toBe(true);
  });
});

describe("request origin checks", () => {
  it("rejects a cross-origin GET before launching anything", async () => {
    const { handler, targets } = createHarness();

    const result = await invoke(handler, editorUrl(SOURCE_MARKER), "GET", {
      origin: "https://evil.example",
    });

    expect(result.status).toBe(403);
    expect(result.body).toContain("cross-origin");
    expect(targets).toHaveLength(0);
  });

  it("rejects cross-site fetch metadata", async () => {
    const { handler, targets } = createHarness();

    for (const site of ["cross-site", "same-site"]) {
      const result = await invoke(handler, editorUrl(SOURCE_MARKER), "GET", {
        "sec-fetch-site": site,
      });
      expect(result.status, site).toBe(403);
    }
    expect(targets).toHaveLength(0);
  });

  it("rejects a cross-origin POST", async () => {
    const { handler, targets } = createHarness();

    const result = await invoke(handler, editorUrl(SOURCE_MARKER), "POST", {
      origin: "https://evil.example",
      "sec-fetch-site": "cross-site",
    });

    expect(result.status).toBe(403);
    expect(targets).toHaveLength(0);
  });

  it("allows same-origin requests", async () => {
    const { handler, targets } = createHarness();

    const result = await invoke(handler, editorUrl(SOURCE_MARKER), "GET", {
      origin: "http://localhost:5173",
      host: "localhost:5173",
      "sec-fetch-site": "same-origin",
    });

    expect(result.status).toBe(200);
    expect(targets).toHaveLength(1);
  });

  it("allows requests without browser origin headers", async () => {
    const { handler, targets } = createHarness();

    const result = await invoke(handler, editorUrl(SOURCE_MARKER), "GET", {
      "user-agent": "curl/8",
    });

    expect(result.status).toBe(200);
    expect(targets).toHaveLength(1);
  });

  it("allows a same-origin request on a non-default port", async () => {
    const { handler, targets } = createHarness({}, { base: "/" });

    const result = await invoke(handler, editorUrl(SOURCE_MARKER), "GET", {
      origin: "http://localhost:4321",
      host: "localhost:4321",
      "sec-fetch-site": "same-origin",
    });

    expect(result.status).toBe(200);
    expect(targets).toHaveLength(1);
  });
});

describe("launch throttling", () => {
  it("coalesces rapid duplicate requests for the same file", async () => {
    const { handler, targets } = createHarness();

    const first = await invoke(handler, editorUrl(SOURCE_MARKER));
    const second = await invoke(handler, editorUrl(SOURCE_MARKER));

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(targets).toHaveLength(1);
  });

  it("still launches the editor for a different file", async () => {
    const { handler, targets } = createHarness();

    await invoke(handler, editorUrl(SOURCE_MARKER));
    const other = await invoke(handler, editorUrl("src/editor.ts:1:1"));

    expect(other.status).toBe(200);
    expect(targets).toHaveLength(2);
  });
});

describe("editor: 'auto' containment", () => {
  it("forwards an in-root file to Vite's endpoint", async () => {
    const { handler } = createHarness({ editor: "auto" });

    const result = await invoke(
      handler,
      editorUrl(SOURCE_MARKER, "/__open-in-editor"),
    );

    expect(result.next).toBe(true);
    expect(result.status).toBe(200);
  });

  it("rejects files outside the project root", async () => {
    const { handler } = createHarness({ editor: "auto" });

    const result = await invoke(
      handler,
      editorUrl("D:/outside/file.tsx:1:1", "/__open-in-editor"),
    );

    expect(result.status).toBe(400);
    expect(result.body).toContain("outside the project root");
    expect(result.next).toBe(false);
  });

  it("rejects traversal that escapes the project root", async () => {
    const { handler } = createHarness({ editor: "auto" });

    const result = await invoke(
      handler,
      editorUrl("../../outside.tsx:1:1", "/__open-in-editor"),
    );

    expect(result.status).toBe(400);
    expect(result.next).toBe(false);
  });

  it("rejects cross-origin requests to Vite's endpoint", async () => {
    const { handler } = createHarness({ editor: "auto" });

    const result = await invoke(
      handler,
      editorUrl(SOURCE_MARKER, "/__open-in-editor"),
      "GET",
      { origin: "https://evil.example" },
    );

    expect(result.status).toBe(403);
    expect(result.next).toBe(false);
  });
});

describe("per-IDE click actions", () => {
  it("rejects an unknown ide with a 400", async () => {
    const { handler } = createIdeHarness({ clickActions: ["open-cursor"] });

    const result = await invoke(
      handler,
      `${editorUrl(SOURCE_MARKER)}&ide=bogus`,
    );

    expect(result.next).toBe(false);
    expect(result.status).toBe(400);
    expect(result.body).toContain("invalid `ide`");
  });

  it("rejects a known IDE that the clickActions config does not include", async () => {
    // Defaults are ["open", "copy-file", "copy-full-path"]: no per-IDE action.
    const { handler } = createIdeHarness();

    for (const ide of ["code", "cursor", "webstorm", "trae", "winc", "rscode"]) {
      const result = await invoke(
        handler,
        `${editorUrl(SOURCE_MARKER)}&ide=${ide}`,
      );
      expect(result.next, ide).toBe(false);
      expect(result.status, ide).toBe(400);
      expect(result.body, ide).toContain("invalid `ide`");
    }
  });

  it("names open-winc among the accepted clickActions in the rejection", async () => {
    const { handler } = createIdeHarness({ clickActions: ["open-cursor"] });

    const result = await invoke(
      handler,
      `${editorUrl(SOURCE_MARKER)}&ide=winc`,
    );

    expect(result.status).toBe(400);
    expect(result.body).toContain("open-winc");
  });

  it("names open-rscode among the accepted clickActions in the rejection", async () => {
    const { handler } = createIdeHarness({ clickActions: ["open-cursor"] });

    const result = await invoke(
      handler,
      `${editorUrl(SOURCE_MARKER)}&ide=rscode`,
    );

    expect(result.status).toBe(400);
    expect(result.body).toContain("open-rscode");
  });

  it("returns a 500 when the configured IDE command is missing from PATH", async () => {
    const { handler } = createIdeHarness({ clickActions: ["open-cursor"] });

    const emptyBinDir = fs.mkdtempSync(path.join(os.tmpdir(), "ttc-empty-bin-"));
    const previousPath = process.env.PATH;
    const previousPathext = process.env.PATHEXT;
    try {
      // Never trust the machine's real PATH: a developer with Cursor installed
      // would otherwise launch the real IDE from this test.
      process.env.PATH = emptyBinDir;
      if (process.platform === "win32") {
        process.env.PATHEXT = ".COM;.EXE;.BAT;.CMD";
      }

      const result = await invoke(
        handler,
        `${editorUrl(SOURCE_MARKER)}&ide=cursor`,
      );

      expect(result.next).toBe(false);
      expect(result.status).toBe(500);
      expect(result.body).toContain("could not open the editor");
    } finally {
      if (previousPath === undefined) delete process.env.PATH;
      else process.env.PATH = previousPath;
      if (previousPathext === undefined) delete process.env.PATHEXT;
      else process.env.PATHEXT = previousPathext;
      fs.rmSync(emptyBinDir, { recursive: true, force: true });
    }
  });

  it("keeps launching the configured editor for a request without an ide", async () => {
    const targets: EditorTarget[] = [];
    const { handler } = createHarness({
      clickActions: ["open-cursor"],
      editor: (target) => {
        targets.push(target);
      },
    });

    const result = await invoke(handler, editorUrl(SOURCE_MARKER));

    expect(result.next).toBe(false);
    expect(result.status).toBe(200);
    expect(targets).toEqual([{ file: SOURCE_FILE, line: 12, column: 3 }]);
  });
});
