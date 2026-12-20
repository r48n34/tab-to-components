import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import {
  buildWindowsCommandLine,
  createWindowsSpawnPlan,
  editorNameOf,
  editorTargetExists,
  escapeWindowsCommandArgument,
  IDE_IDS,
  ideOfClickAction,
  isIdeId,
  parseEditorFilePath,
  parseEditorTarget,
  presetEditorArgs,
  resolveEditorInvocation,
  splitCommandLine,
  createEditorLauncher,
  type IdeId,
} from "../src/editor.js";
import type { EditorTarget } from "../src/types.js";

const TARGET: EditorTarget = {
  file: "D:/app/src/App.tsx",
  line: 12,
  column: 7,
};

describe("splitCommandLine", () => {
  it("splits plain commands", () => {
    expect(splitCommandLine("code --wait")).toEqual(["code", "--wait"]);
  });

  it("keeps double-quoted segments together", () => {
    expect(
      splitCommandLine('"C:\\Program Files\\My IDE\\ide.exe" --goto {file}'),
    ).toEqual(["C:\\Program Files\\My IDE\\ide.exe", "--goto", "{file}"]);
  });

  it("keeps single-quoted segments together", () => {
    expect(splitCommandLine("'my ide' --line {line}")).toEqual([
      "my ide",
      "--line",
      "{line}",
    ]);
  });

  it("collapses whitespace and ignores empty input", () => {
    expect(splitCommandLine("  code   --reuse-window ")).toEqual([
      "code",
      "--reuse-window",
    ]);
    expect(splitCommandLine("   ")).toEqual([]);
  });
});

describe("editorNameOf", () => {
  it("normalises executables and shims", () => {
    expect(editorNameOf("code")).toBe("code");
    expect(editorNameOf("code.cmd")).toBe("code");
    expect(editorNameOf("C:\\Program Files\\Microsoft VS Code\\Code.exe")).toBe(
      "code",
    );
    expect(editorNameOf("CURSOR")).toBe("cursor");
  });
});

describe("presetEditorArgs", () => {
  it("uses --goto for VS Code, Cursor, Trae, RSCode and other VS Code family editors", () => {
    for (const editor of ["code", "code-insiders", "cursor", "trae", "rscode", "codium"]) {
      expect(presetEditorArgs(editor, TARGET), editor).toEqual([
        "-r",
        "-g",
        "D:/app/src/App.tsx:12:7",
      ]);
    }
  });

  it("uses line/column flags for JetBrains editors", () => {
    expect(presetEditorArgs("webstorm", TARGET)).toEqual([
      "--line",
      "12",
      "--column",
      "7",
      "D:/app/src/App.tsx",
    ]);
    expect(presetEditorArgs("idea", TARGET)).toEqual([
      "--line",
      "12",
      "--column",
      "7",
      "D:/app/src/App.tsx",
    ]);
  });

  it("uses file:line:column for colon-style editors, including Winc", () => {
    for (const editor of ["zed", "subl", "atom", "charm", "winc"]) {
      expect(presetEditorArgs(editor, TARGET), editor).toEqual([
        "D:/app/src/App.tsx:12:7",
      ]);
    }
  });

  it("uses editor-specific position flags for vim, emacs and notepad++", () => {
    expect(presetEditorArgs("vim", TARGET)).toEqual([
      "+call cursor(12, 7)",
      "D:/app/src/App.tsx",
    ]);
    expect(presetEditorArgs("emacs", TARGET)).toEqual([
      "+12:7",
      "D:/app/src/App.tsx",
    ]);
    expect(presetEditorArgs("notepad++", TARGET)).toEqual([
      "-n12",
      "-c7",
      "D:/app/src/App.tsx",
    ]);
  });

  it("returns undefined for unknown editors", () => {
    expect(presetEditorArgs("pi", TARGET)).toBeUndefined();
    expect(presetEditorArgs("my-ide", TARGET)).toBeUndefined();
  });
});

describe("IDE ids and click actions", () => {
  it("lists exactly the six supported IDE ids", () => {
    expect(IDE_IDS).toEqual(["code", "cursor", "webstorm", "trae", "winc", "rscode"]);
  });

  it("recognises every IDE id and nothing else", () => {
    for (const ide of ["code", "cursor", "webstorm", "trae", "winc", "rscode"] as IdeId[]) {
      expect(isIdeId(ide), ide).toBe(true);
    }
    for (const value of [
      "phpstorm",
      "Winc",
      "RSCode",
      "open-cursor",
      "open-winc",
      "open-rscode",
      "auto",
      "Cursor",
      "",
      " code",
      null,
      undefined,
      42,
      {},
    ]) {
      expect(isIdeId(value), String(value)).toBe(false);
    }
  });

  it("maps each per-IDE click action to its IDE", () => {
    const mapping: Record<string, IdeId | null> = {
      "open": null,
      "open-code": "code",
      "open-cursor": "cursor",
      "open-webstorm": "webstorm",
      "open-trae": "trae",
      "open-winc": "winc",
      "open-rscode": "rscode",
      "copy-file": null,
      "copy-path": null,
      "copy-full-path": null,
      "copy-location": null,
    };
    for (const [action, expected] of Object.entries(mapping)) {
      expect(
        ideOfClickAction(action as Parameters<typeof ideOfClickAction>[0]),
        action,
      ).toBe(expected);
    }
  });

  it("returns null for an action that is not a known click action", () => {
    expect(ideOfClickAction("open-phpstorm" as never)).toBeNull();
  });
});

describe("resolveEditorInvocation", () => {
  it("resolves preset names", () => {
    expect(resolveEditorInvocation("cursor", TARGET)).toEqual({
      command: "cursor",
      args: ["-r", "-g", "D:/app/src/App.tsx:12:7"],
    });
    expect(resolveEditorInvocation("winc", TARGET)).toEqual({
      command: "winc",
      args: ["D:/app/src/App.tsx:12:7"],
    });
    expect(resolveEditorInvocation("rscode", TARGET)).toEqual({
      command: "rscode",
      args: ["-r", "-g", "D:/app/src/App.tsx:12:7"],
    });
  });

  it("treats an unknown bare command generically", () => {
    expect(resolveEditorInvocation("pi", TARGET)).toEqual({
      command: "pi",
      args: ["D:/app/src/App.tsx:12:7"],
    });
  });

  it("expands command templates", () => {
    expect(
      resolveEditorInvocation("my-ide --goto {file}:{line}:{column}", TARGET),
    ).toEqual({
      command: "my-ide",
      args: ["--goto", "D:/app/src/App.tsx:12:7"],
    });
  });

  it("appends the target when a template has no placeholders", () => {
    expect(resolveEditorInvocation("my-ide --reuse", TARGET)).toEqual({
      command: "my-ide",
      args: ["--reuse", "D:/app/src/App.tsx:12:7"],
    });
  });

  it("expands the object form", () => {
    expect(
      resolveEditorInvocation(
        { command: "my-ide", args: ["--line", "{line}", "--column", "{column}", "{file}"] },
        TARGET,
      ),
    ).toEqual({
      command: "my-ide",
      args: ["--line", "12", "--column", "7", "D:/app/src/App.tsx"],
    });
  });

  it("appends the target to object args without placeholders", () => {
    expect(
      resolveEditorInvocation({ command: "my-ide", args: ["--goto"] }, TARGET),
    ).toEqual({
      command: "my-ide",
      args: ["--goto", "D:/app/src/App.tsx:12:7"],
    });
  });

  it("expands placeholders in the command itself", () => {
    expect(
      resolveEditorInvocation({ command: "{file}" }, TARGET),
    ).toEqual({
      command: "D:/app/src/App.tsx",
      args: ["D:/app/src/App.tsx:12:7"],
    });
  });

  it("rejects empty editor strings and empty commands", () => {
    expect(() => resolveEditorInvocation("  ", TARGET)).toThrow();
    expect(() => resolveEditorInvocation({ command: "" }, TARGET)).toThrow();
  });
});

describe("parseEditorTarget", () => {
  const root = "D:/Github/app";

  it("parses an absolute file with line and column", () => {
    expect(parseEditorTarget("D:/Github/app/app/routes/home.tsx:20:9", root)).toEqual({
      file: "D:/Github/app/app/routes/home.tsx",
      line: 20,
      column: 9,
    });
  });

  it("defaults the column to 1", () => {
    expect(
      parseEditorTarget("D:/Github/app/app/routes/home.tsx:20", root),
    ).toEqual({
      file: "D:/Github/app/app/routes/home.tsx",
      line: 20,
      column: 1,
    });
  });

  it("resolves project-relative paths", () => {
    expect(parseEditorTarget("app/routes/home.tsx:3:4", root)).toEqual({
      file: "D:/Github/app/app/routes/home.tsx",
      line: 3,
      column: 4,
    });
  });

  it("rejects paths outside the project root", () => {
    expect(parseEditorTarget("D:/other/app.tsx:1:2", root)).toBeUndefined();
    expect(parseEditorTarget("../outside.tsx:1:2", root)).toBeUndefined();
  });

  it("rejects missing or invalid positions", () => {
    expect(parseEditorTarget("D:/Github/app/app.tsx", root)).toBeUndefined();
    expect(parseEditorTarget("D:/Github/app/app.tsx:0:1", root)).toBeUndefined();
    expect(parseEditorTarget("D:/Github/app/app.tsx:1:0", root)).toBeUndefined();
    expect(parseEditorTarget("", root)).toBeUndefined();
  });

  it("accepts file:// URLs", () => {
    const target = parseEditorTarget(
      "file:///D:/Github/app/app/routes/home.tsx:5:6",
      root,
    );
    expect(target?.line).toBe(5);
    expect(target?.column).toBe(6);
  });
});

describe("parseEditorTarget with a POSIX root", () => {
  const root = "/home/runner/app";

  it("parses absolute and project-relative POSIX paths", () => {
    expect(parseEditorTarget(`${root}/app/routes/home.tsx:3:4`, root)).toEqual({
      file: `${root}/app/routes/home.tsx`,
      line: 3,
      column: 4,
    });
    expect(parseEditorTarget("app/routes/home.tsx:3:4", root)).toEqual({
      file: `${root}/app/routes/home.tsx`,
      line: 3,
      column: 4,
    });
  });

  it("rejects POSIX paths outside the project root", () => {
    expect(parseEditorTarget("/home/runner/outside.tsx:1:2", root)).toBeUndefined();
    expect(parseEditorTarget("../outside.tsx:1:2", root)).toBeUndefined();
  });
});

describe("createEditorLauncher", () => {
  it("calls a custom launcher function with the target", async () => {
    const calls: EditorTarget[] = [];
    const launcher = createEditorLauncher((target) => {
      calls.push(target);
    });
    await launcher(TARGET);
    expect(calls).toEqual([TARGET]);
  });

  it("awaits async custom launchers", async () => {
    let finished = false;
    const launcher = createEditorLauncher(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      finished = true;
    });
    await launcher(TARGET);
    expect(finished).toBe(true);
  });

  it("reports custom launcher failures through onError instead of throwing", async () => {
    const errors: string[] = [];
    const launcher = createEditorLauncher(
      () => {
        throw new Error("launcher exploded");
      },
      { onError: (message) => errors.push(message) },
    );
    await expect(launcher(TARGET)).resolves.toBeUndefined();
    expect(errors[0]).toContain("launcher exploded");
  });

  it("reports invalid editor definitions through onError", async () => {
    const errors: string[] = [];
    const launcher = createEditorLauncher("", {
      onError: (message) => errors.push(message),
    });
    await launcher(TARGET);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("Could not resolve the editor command");
  });

  it("reports asynchronous custom launcher failures through onError", async () => {
    const errors: string[] = [];
    const launcher = createEditorLauncher(
      async () => {
        throw new Error("async launcher exploded");
      },
      { onError: (message) => errors.push(message) },
    );

    await expect(launcher(TARGET)).resolves.toBeUndefined();
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("async launcher exploded");
  });

  it("reports invalid object editor definitions through onError", async () => {
    const errors: string[] = [];
    const launcher = createEditorLauncher(
      { command: "   " },
      { onError: (message) => errors.push(message) },
    );

    await launcher(TARGET);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("Could not resolve the editor command");
    expect(errors[0]).toContain("non-empty");
  });

  it("rejects a missing command when strict, but reports it through onError otherwise", async () => {
    // No such binary can be installed: the strict launcher must surface the
    // resolution/spawn failure instead of swallowing it, so the endpoint can
    // answer 500.
    const missing = "ttc-editor-that-does-not-exist-7f3c";
    const strictLauncher = createEditorLauncher(missing, { strict: true });
    await expect(
      Promise.resolve().then(() => strictLauncher(TARGET)),
    ).rejects.toThrow();

    // Non-strict launchers stay fire-and-forget and report the failure through
    // their callback. An empty editor string fails during resolution on every
    // platform, which keeps this half of the test platform-neutral.
    const errors: string[] = [];
    const lenientLauncher = createEditorLauncher("", {
      onError: (message) => errors.push(message),
    });
    await expect(
      Promise.resolve().then(() => lenientLauncher(TARGET)),
    ).resolves.toBeUndefined();
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("Could not resolve the editor command");
  });
});

describe("editorNameOf path styles", () => {
  it("normalises POSIX paths, shims and trailing slashes", () => {
    expect(editorNameOf("/usr/local/bin/code")).toBe("code");
    expect(editorNameOf("C:\\tools\\cursor\\Cursor.exe")).toBe("cursor");
    expect(editorNameOf("code.bat")).toBe("code");
    expect(editorNameOf("code/")).toBe("code");
    expect(editorNameOf("C:\\Program Files\\Code\\Code.COM")).toBe("code");
  });
});

describe("every preset family", () => {
  it("uses the VS Code arguments for forks and remote editors", () => {
    for (const editor of [
      "windsurf",
      "trae",
      "rscode",
      "antigravity",
      "C:/Program Files/Code/Code.exe",
    ]) {
      expect(presetEditorArgs(editor, TARGET), editor).toEqual([
        "-r",
        "-g",
        "D:/app/src/App.tsx:12:7",
      ]);
    }
  });

  it("uses JetBrains line/column flags", () => {
    for (const editor of ["fleet", "rubymine", "goland", "phpstorm"]) {
      expect(presetEditorArgs(editor, TARGET), editor).toEqual([
        "--line",
        "12",
        "--column",
        "7",
        "D:/app/src/App.tsx",
      ]);
    }
  });

  it("uses colon-style arguments", () => {
    for (const editor of ["sublime_text", "textmate", "wstorm", "atom", "winc"]) {
      expect(presetEditorArgs(editor, TARGET), editor).toEqual([
        "D:/app/src/App.tsx:12:7",
      ]);
    }
  });

  it("uses vim, emacs and notepad++ arguments", () => {
    for (const editor of ["nvim", "mvim", "gvim"]) {
      expect(presetEditorArgs(editor, TARGET), editor).toEqual([
        "+call cursor(12, 7)",
        "D:/app/src/App.tsx",
      ]);
    }
    expect(presetEditorArgs("emacsclient", TARGET)).toEqual([
      "+12:7",
      "D:/app/src/App.tsx",
    ]);
    expect(presetEditorArgs("notepadplusplus", TARGET)).toEqual([
      "-n12",
      "-c7",
      "D:/app/src/App.tsx",
    ]);
  });
});

describe("resolveEditorInvocation templates", () => {
  it("expands a template that only uses a line placeholder", () => {
    expect(
      resolveEditorInvocation("my-ide --line {line} --reuse", TARGET),
    ).toEqual({
      command: "my-ide",
      args: ["--line", "12", "--reuse"],
    });
  });

  it("keeps quoted template segments together", () => {
    expect(
      resolveEditorInvocation(
        '"C:\\Program Files\\My IDE\\ide.exe" --goto {file}:{line}:{column}',
        TARGET,
      ),
    ).toEqual({
      command: "C:\\Program Files\\My IDE\\ide.exe",
      args: ["--goto", "D:/app/src/App.tsx:12:7"],
    });
  });

  it("expands placeholders in object args and keeps explicit args", () => {
    expect(
      resolveEditorInvocation(
        {
          command: "my-ide",
          args: ["--goto", "{file}:{line}:{column}", "--wait"],
        },
        TARGET,
      ),
    ).toEqual({
      command: "my-ide",
      args: ["--goto", "D:/app/src/App.tsx:12:7", "--wait"],
    });
  });

  it("appends the target to object args with no placeholder", () => {
    expect(
      resolveEditorInvocation({ command: "my-ide", args: [] }, TARGET),
    ).toEqual({
      command: "my-ide",
      args: ["D:/app/src/App.tsx:12:7"],
    });
  });
});

describe("parseEditorTarget path styles", () => {
  const windowsRoot = "D:/Github/app";

  it("accepts a root with a trailing slash", () => {
    expect(
      parseEditorTarget("D:/Github/app/app/routes/home.tsx:1:2", `${windowsRoot}/`),
    ).toEqual({
      file: "D:/Github/app/app/routes/home.tsx",
      line: 1,
      column: 2,
    });
  });

  it("does not accept a sibling that only shares a prefix", () => {
    expect(
      parseEditorTarget("D:/Github/application/file.tsx:1:2", windowsRoot),
    ).toBeUndefined();
  });

  it("trims whitespace around the marker", () => {
    expect(
      parseEditorTarget("  D:/Github/app/app/routes/home.tsx:4:5  ", windowsRoot),
    ).toEqual({
      file: "D:/Github/app/app/routes/home.tsx",
      line: 4,
      column: 5,
    });
  });

  it("decodes file URLs with percent-encoded spaces", () => {
    expect(
      parseEditorTarget(
        "file:///D:/Github/app/my%20page.tsx:2:3",
        windowsRoot,
      ),
    ).toEqual({
      file: "D:/Github/app/my page.tsx",
      line: 2,
      column: 3,
    });
  });

  it.skipIf(process.platform === "win32")("parses POSIX file URLs", () => {
    const root = "/home/runner/app";
    expect(
      parseEditorTarget(
        "file:///home/runner/app/app/routes/home.tsx:6:7",
        root,
      ),
    ).toEqual({
      file: "/home/runner/app/app/routes/home.tsx",
      line: 6,
      column: 7,
    });
  });

  it("rejects malformed file URLs without throwing", () => {
    expect(() =>
      parseEditorTarget("file://:1:1", windowsRoot),
    ).not.toThrow();
    expect(parseEditorTarget("file://:1:1", windowsRoot)).toBeUndefined();
  });
});

describe("editorTargetExists", () => {
  const sourceFile = fileURLToPath(new URL("../src/index.ts", import.meta.url));

  it("accepts existing regular files", () => {
    expect(
      editorTargetExists({ file: sourceFile, line: 1, column: 1 }),
    ).toBe(true);
  });

  it("rejects missing files and directories", () => {
    expect(
      editorTargetExists({
        file: fileURLToPath(new URL("../src/does-not-exist.ts", import.meta.url)),
        line: 1,
        column: 1,
      }),
    ).toBe(false);
    expect(
      editorTargetExists({
        file: fileURLToPath(new URL("../src", import.meta.url)),
        line: 1,
        column: 1,
      }),
    ).toBe(false);
  });
});

const temporaryDirectories: string[] = [];

function makeTemporaryDirectory(prefix: string): string {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  temporaryDirectories.push(directory);
  return directory;
}

afterAll(() => {
  for (const directory of temporaryDirectories) {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

describe("windows command line escaping", () => {
  it("escapes cmd.exe metacharacters in an argument and quotes the token", () => {
    expect(
      buildWindowsCommandLine({
        command: "code",
        args: ["-r", "-g", "D:/proj/src/a&b/App.tsx:1:1"],
      }),
    ).toBe('code -r -g ^"D:/proj/src/a^&b/App.tsx:1:1^"');
  });

  it("leaves ordinary tokens untouched and quotes spaces", () => {
    expect(
      buildWindowsCommandLine({
        command: "code",
        args: ["-r", "D:/My Project/App.tsx:1:1"],
      }),
    ).toBe('code -r "D:/My Project/App.tsx:1:1"');
  });

  it("rejects tokens cmd.exe would expand or split", () => {
    expect(() => escapeWindowsCommandArgument("D:/proj/%TEMP%/App.tsx")).toThrow(
      /%/,
    );
    expect(() => escapeWindowsCommandArgument("D:/proj/a\nb.tsx")).toThrow(
      /line break/,
    );
    expect(() => escapeWindowsCommandArgument("D:/proj/a\rb.tsx")).toThrow(
      /line break/,
    );
  });
});

describe("windows spawn plan", () => {
  const command = { command: "fake-editor", args: ["-g", "D:/proj/a&b/App.tsx:1:1"] };

  it("runs a .cmd shim through cmd.exe with an escaped command line", () => {
    const binDirectory = makeTemporaryDirectory("ttc-editor-bin-");
    const projectDirectory = makeTemporaryDirectory("ttc-editor-project-");
    const shim = path.join(binDirectory, "fake-editor.CMD");
    fs.writeFileSync(shim, "@echo off\r\n", "utf8");
    const env: NodeJS.ProcessEnv = {
      PATH: binDirectory,
      PATHEXT: ".CMD;.EXE",
      ComSpec: "C:/Windows/System32/cmd.exe",
    };

    const plan = createWindowsSpawnPlan(command, env, projectDirectory);

    expect(plan.file).toBe("C:/Windows/System32/cmd.exe");
    expect(plan.args.slice(0, 3)).toEqual(["/d", "/s", "/c"]);
    expect(plan.windowsVerbatimArguments).toBe(true);
    expect(plan.args[3]).toContain(path.resolve(shim));
    expect(plan.args[3]).toContain("^&");
    expect(plan.args[3]).toContain('^"');
  });

  it("spawns an .exe directly without a shell", () => {
    const binDirectory = makeTemporaryDirectory("ttc-editor-bin-");
    const projectDirectory = makeTemporaryDirectory("ttc-editor-project-");
    const executable = path.join(binDirectory, "fake-editor.EXE");
    fs.writeFileSync(executable, "fake", "utf8");
    const env: NodeJS.ProcessEnv = { PATH: binDirectory, PATHEXT: ".CMD;.EXE" };

    const plan = createWindowsSpawnPlan(command, env, projectDirectory);

    expect(plan.file).toBe(executable);
    expect(plan.args).toEqual(command.args);
    expect(plan.windowsVerbatimArguments).toBe(false);
  });

  it("does not resolve an executable planted in the project directory", () => {
    const projectDirectory = makeTemporaryDirectory("ttc-editor-planted-");
    fs.writeFileSync(
      path.join(projectDirectory, "code.CMD"),
      "@echo off\r\n",
      "utf8",
    );
    const env: NodeJS.ProcessEnv = { PATH: projectDirectory, PATHEXT: ".CMD" };

    expect(() =>
      createWindowsSpawnPlan(
        { command: "code", args: [] },
        env,
        projectDirectory,
      ),
    ).toThrow(/on PATH/);
  });

  it("reports a command that is not on PATH", () => {
    const emptyDirectory = makeTemporaryDirectory("ttc-editor-empty-");
    const env: NodeJS.ProcessEnv = { PATH: emptyDirectory, PATHEXT: ".CMD" };

    expect(() =>
      createWindowsSpawnPlan(
        { command: "definitely-not-an-editor", args: [] },
        env,
        makeTemporaryDirectory("ttc-editor-project-"),
      ),
    ).toThrow(/on PATH/);
  });
});

describe("parseEditorFilePath", () => {
  const root = "D:/Github/app";

  it("accepts a bare in-root path and strips an optional position suffix", () => {
    expect(parseEditorFilePath("app/routes/home.tsx", root)).toBe(
      "D:/Github/app/app/routes/home.tsx",
    );
    expect(parseEditorFilePath("app/routes/home.tsx:3:4", root)).toBe(
      "D:/Github/app/app/routes/home.tsx",
    );
  });

  it("rejects paths outside the project root", () => {
    expect(parseEditorFilePath("../outside.tsx", root)).toBeUndefined();
    expect(parseEditorFilePath("D:/outside/file.tsx", root)).toBeUndefined();
    expect(parseEditorFilePath("", root)).toBeUndefined();
  });
});
