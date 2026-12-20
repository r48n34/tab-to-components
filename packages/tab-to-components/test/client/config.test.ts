import { describe, expect, it } from "vitest";

import {
  DEFAULT_CONFIG,
  install,
  isModifierHeld,
  resolveConfig,
} from "../../src/client/index";

describe("resolveConfig", () => {
  it("falls back to the documented defaults", () => {
    expect(resolveConfig()).toEqual(DEFAULT_CONFIG);
    expect(resolveConfig(null)).toEqual(DEFAULT_CONFIG);
  });

  it("normalizes base to start and end with a slash", () => {
    expect(resolveConfig({ base: "/app" }).base).toBe("/app/");
    expect(resolveConfig({ base: "app" }).base).toBe("/app/");
    expect(resolveConfig({ base: "/" }).base).toBe("/");
    expect(resolveConfig({ base: "  " }).base).toBe("/");
  });

  it("normalizes the project root to forward slashes without a trailing slash", () => {
    expect(resolveConfig({ root: "D:\\work\\project\\" }).root).toBe("D:/work/project");
    expect(resolveConfig({ root: "/home/dev/project/" }).root).toBe("/home/dev/project");
  });

  it("keeps only known modifier keys and dedupes them", () => {
    expect(resolveConfig({ keyboard: ["alt", "shift", "alt"] }).keyboard).toEqual([
      "alt",
      "shift",
    ]);
    expect(resolveConfig({ keyboard: ["hyper"] as never }).keyboard).toEqual(["alt"]);
    expect(resolveConfig({ keyboard: [] }).keyboard).toEqual(["alt"]);
  });

  it("normalizes the open mode and endpoint", () => {
    expect(resolveConfig({ open: "element" }).open).toBe("element");
    expect(resolveConfig({ open: "bogus" as never }).open).toBe("component");
    expect(resolveConfig({ editorEndpoint: "/__open-in-editor" }).editorEndpoint).toBe(
      "__open-in-editor",
    );
    expect(resolveConfig({ editorEndpoint: "" }).editorEndpoint).toBe("__open-in-editor");
  });

  it("coerces the menu flag and keeps a version string", () => {
    expect(resolveConfig({ menu: false }).menu).toBe(false);
    expect(resolveConfig({ menu: true }).menu).toBe(true);
    expect(resolveConfig({ version: "1.2.3" }).version).toBe("1.2.3");
  });

  it("defaults the overlay to the dark theme and accepts light", () => {
    expect(DEFAULT_CONFIG.theme).toBe("dark");
    expect(resolveConfig().theme).toBe("dark");
    expect(resolveConfig({ theme: "light" }).theme).toBe("light");
    expect(resolveConfig({ theme: "dark" }).theme).toBe("dark");
  });

  it("falls back to dark for an unknown theme", () => {
    expect(resolveConfig({ theme: "solarized" as never }).theme).toBe("dark");
  });

  it("defaults the crosshair ruler to off and accepts each axis", () => {
    expect(DEFAULT_CONFIG.crosshair).toBe(false);
    expect(resolveConfig().crosshair).toBe(false);
    expect(resolveConfig({ crosshair: "both" }).crosshair).toBe("both");
    expect(resolveConfig({ crosshair: "x" }).crosshair).toBe("x");
    expect(resolveConfig({ crosshair: "y" }).crosshair).toBe("y");
  });

  it("treats crosshair: true as both axes and rejects unknown modes", () => {
    expect(resolveConfig({ crosshair: true } as never).crosshair).toBe("both");
    expect(resolveConfig({ crosshair: "diagonal" } as never).crosshair).toBe(false);
    expect(resolveConfig({ crosshair: 1 } as never).crosshair).toBe(false);
  });

  it("defaults the crosshair readout to pixels and accepts each unit", () => {
    expect(DEFAULT_CONFIG.crosshairUnit).toEqual(["px"]);
    expect(resolveConfig().crosshairUnit).toEqual(["px"]);
    expect(resolveConfig({ crosshairUnit: "cm" }).crosshairUnit).toEqual(["cm"]);
    expect(resolveConfig({ crosshairUnit: "mm" }).crosshairUnit).toEqual(["mm"]);
    expect(resolveConfig({ crosshairUnit: "in" }).crosshairUnit).toEqual(["in"]);
    expect(resolveConfig({ crosshairUnit: "rem" }).crosshairUnit).toEqual([
      "rem",
    ]);
  });

  it("keeps several crosshair units in order and dedupes them", () => {
    expect(
      resolveConfig({ crosshairUnit: ["px", "cm"] }).crosshairUnit,
    ).toEqual(["px", "cm"]);
    expect(
      resolveConfig({ crosshairUnit: ["cm", "px", "cm", "in"] }).crosshairUnit,
    ).toEqual(["cm", "px", "in"]);
  });

  it("drops unknown crosshair units and falls back to pixels", () => {
    expect(
      resolveConfig({ crosshairUnit: ["furlong", "cm"] as never }).crosshairUnit,
    ).toEqual(["cm"]);
    expect(
      resolveConfig({ crosshairUnit: ["furlong"] as never }).crosshairUnit,
    ).toEqual(["px"]);
    expect(resolveConfig({ crosshairUnit: [] }).crosshairUnit).toEqual(["px"]);
    expect(resolveConfig({ crosshairUnit: "furlong" as never }).crosshairUnit).toEqual(
      ["px"],
    );
    expect(resolveConfig({ crosshairUnit: 1 } as never).crosshairUnit).toEqual([
      "px",
    ]);
  });

  it("defaults the measurement point key to Z and normalizes letters/digits", () => {
    expect(DEFAULT_CONFIG.crosshairPointKey).toBe("z");
    expect(resolveConfig().crosshairPointKey).toBe("z");
    expect(resolveConfig({ crosshairPointKey: " P " }).crosshairPointKey).toBe(
      "p",
    );
    expect(resolveConfig({ crosshairPointKey: "Z" }).crosshairPointKey).toBe("z");
    expect(resolveConfig({ crosshairPointKey: "7" }).crosshairPointKey).toBe("7");
  });

  it("falls back to Z for invalid measurement point keys", () => {
    for (const key of ["", "ab", "!", " ", 42]) {
      expect(
        resolveConfig({ crosshairPointKey: key as never }).crosshairPointKey,
      ).toBe("z");
    }
  });

  it("keeps crosshair colors unset by default and trims valid CSS colors", () => {
    expect(DEFAULT_CONFIG.crosshairLineColor).toBeUndefined();
    expect(DEFAULT_CONFIG.crosshairTextColor).toBeUndefined();
    expect(resolveConfig().crosshairLineColor).toBeUndefined();
    expect(resolveConfig().crosshairTextColor).toBeUndefined();

    expect(
      resolveConfig({ crosshairLineColor: " #ff3355 " }).crosshairLineColor,
    ).toBe("#ff3355");
    expect(
      resolveConfig({ crosshairLineColor: "rgb(255 51 85 / 60%)" })
        .crosshairLineColor,
    ).toBe("rgb(255 51 85 / 60%)");
    expect(
      resolveConfig({ crosshairTextColor: "RebeccaPurple" }).crosshairTextColor,
    ).toBe("RebeccaPurple");
    expect(
      resolveConfig({ crosshairTextColor: "oklch(70% 0.2 20)" }).crosshairTextColor,
    ).toBe("oklch(70% 0.2 20)");
  });

  it("drops invalid crosshair colors so the theme palette applies", () => {
    expect(
      resolveConfig({ crosshairLineColor: "url(evil)" }).crosshairLineColor,
    ).toBeUndefined();
    expect(
      resolveConfig({ crosshairLineColor: "#12" }).crosshairLineColor,
    ).toBeUndefined();
    expect(
      resolveConfig({ crosshairLineColor: "not-a-color" }).crosshairLineColor,
    ).toBeUndefined();
    expect(
      resolveConfig({ crosshairTextColor: "red; background: blue" })
        .crosshairTextColor,
    ).toBeUndefined();
    expect(
      resolveConfig({ crosshairTextColor: "x".repeat(65) }).crosshairTextColor,
    ).toBeUndefined();
    expect(
      resolveConfig({ crosshairTextColor: 42 as never }).crosshairTextColor,
    ).toBeUndefined();
  });

  it("defaults the click action picker to open, file name and full path", () => {
    expect(DEFAULT_CONFIG.clickActions).toEqual([
      "open",
      "copy-file",
      "copy-full-path",
    ]);
    expect(resolveConfig().clickActions).toEqual([
      "open",
      "copy-file",
      "copy-full-path",
    ]);
  });

  it("keeps known click actions in order and dedupes them", () => {
    expect(
      resolveConfig({
        clickActions: [
          "copy-file",
          "open",
          "copy-file",
          "copy-path",
          "copy-full-path",
        ],
      }).clickActions,
    ).toEqual(["copy-file", "open", "copy-path", "copy-full-path"]);
  });

  it("keeps the per-IDE open actions in order and dedupes them", () => {
    expect(
      resolveConfig({
        clickActions: [
          "open-cursor",
          "open-code",
          "open-webstorm",
          "open-trae",
          "open-winc",
          "open-rscode",
        ],
      }).clickActions,
    ).toEqual([
      "open-cursor",
      "open-code",
      "open-webstorm",
      "open-trae",
      "open-winc",
      "open-rscode",
    ]);

    expect(
      resolveConfig({
        clickActions: [
          "open-trae",
          "copy-file",
          "open-trae",
          "open-code",
          "open-trae",
        ],
      }).clickActions,
    ).toEqual(["open-trae", "copy-file", "open-code"]);
  });

  it("accepts a single per-IDE open action as a shorthand", () => {
    expect(
      resolveConfig({ clickActions: "open-webstorm" as never }).clickActions,
    ).toEqual(["open-webstorm"]);
    expect(
      resolveConfig({ clickActions: "open-winc" as never }).clickActions,
    ).toEqual(["open-winc"]);
    expect(
      resolveConfig({ clickActions: "open-rscode" as never }).clickActions,
    ).toEqual(["open-rscode"]);
  });

  it("drops unknown click actions and falls back to the defaults", () => {
    expect(
      resolveConfig({ clickActions: ["nope" as never] }).clickActions,
    ).toEqual(["open", "copy-file", "copy-full-path"]);
    expect(resolveConfig({ clickActions: [] }).clickActions).toEqual([
      "open",
      "copy-file",
      "copy-full-path",
    ]);
  });

  it("drops an unknown action without resetting the known ones", () => {
    expect(
      resolveConfig({ clickActions: ["open-cursor", "open-sidebar"] as never })
        .clickActions,
    ).toEqual(["open-cursor"]);
  });

  it("accepts a single action as a shorthand", () => {
    expect(
      resolveConfig({ clickActions: "open" as never }).clickActions,
    ).toEqual(["open"]);
  });

  it("passes the AI and share presets through", () => {
    expect(
      resolveConfig({
        clickActions: [
          "copy-ai-context",
          "copy-mention",
          "copy-markdown",
          "copy-chain",
        ],
      }).clickActions,
    ).toEqual([
      "copy-ai-context",
      "copy-mention",
      "copy-markdown",
      "copy-chain",
    ]);
  });
});

describe("customActions config", () => {
  it("defaults to no custom actions", () => {
    expect(DEFAULT_CONFIG.customActions).toEqual([]);
    expect(resolveConfig().customActions).toEqual([]);
  });

  it("keeps valid custom actions in order", () => {
    expect(
      resolveConfig({
        customActions: [
          {
            id: "review",
            label: "Copy review prompt",
            copy: "Review {name} at {location}",
            icon: "sparkles",
          },
          {
            id: "issue",
            label: "Copy issue reference",
            copy: "{chain} ({file})",
          },
        ],
      }).customActions,
    ).toEqual([
      {
        id: "review",
        label: "Copy review prompt",
        copy: "Review {name} at {location}",
        icon: "sparkles",
      },
      {
        id: "issue",
        label: "Copy issue reference",
        copy: "{chain} ({file})",
      },
    ]);
  });

  it("drops malformed entries instead of trusting the injected config", () => {
    expect(
      resolveConfig({
        customActions: [
          { id: "ok", label: "Fine", copy: "{file}" },
          { id: "", label: "No id", copy: "{file}" },
          { id: "bad id", label: "Bad id", copy: "{file}" },
          { id: "ok", label: "Duplicate", copy: "{file}" },
          { id: "no-label", label: "   ", copy: "{file}" },
          { id: "no-copy", label: "No copy", copy: "   " },
          { id: "too-long", label: "L".repeat(81), copy: "{file}" },
          null,
          "nope",
        ] as never,
      }).customActions,
    ).toEqual([{ id: "ok", label: "Fine", copy: "{file}" }]);
  });

  it("ignores an unknown custom icon but keeps the action", () => {
    expect(
      resolveConfig({
        customActions: [
          { id: "x", label: "X", copy: "{file}", icon: "rocket" as never },
        ],
      }).customActions,
    ).toEqual([{ id: "x", label: "X", copy: "{file}" }]);
  });

  it("falls back to an empty list for a non-array value", () => {
    expect(
      resolveConfig({ customActions: "nope" as never }).customActions,
    ).toEqual([]);
    expect(resolveConfig({ customActions: null as never }).customActions).toEqual(
      [],
    );
  });

  it("caps the number of custom actions", () => {
    const actions = Array.from({ length: 20 }, (_, index) => ({
      id: `action-${index}`,
      label: `Action ${index}`,
      copy: "{file}",
    }));
    expect(resolveConfig({ customActions: actions }).customActions).toHaveLength(
      12,
    );
  });
});

describe("install without a DOM", () => {
  it("is a no-op outside the browser", () => {
    expect(typeof window).toBe("undefined");
    const cleanup = install({ root: "D:/proj" });
    expect(typeof cleanup).toBe("function");
    cleanup();
    expect(globalThis.__TTC_READY__).toBeUndefined();
    expect(globalThis.__TTC_INSTALLED__).toBeUndefined();
  });
});

describe("isModifierHeld", () => {
  const held = (keys: Partial<Record<"altKey" | "ctrlKey" | "metaKey" | "shiftKey", boolean>>) => ({
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    ...keys,
  });

  it("returns false for an empty keyboard configuration", () => {
    expect(isModifierHeld(held({ altKey: true }), [])).toBe(false);
  });

  it("requires every configured modifier", () => {
    expect(isModifierHeld(held({ altKey: true }), ["alt"])).toBe(true);
    expect(isModifierHeld(held({ altKey: true }), ["alt", "shift"])).toBe(false);
    expect(
      isModifierHeld(held({ altKey: true, shiftKey: true }), ["alt", "shift"]),
    ).toBe(true);
  });

  it("ignores modifiers that are not configured", () => {
    expect(
      isModifierHeld(
        held({ altKey: true, ctrlKey: true, metaKey: true, shiftKey: true }),
        ["alt"],
      ),
    ).toBe(true);
  });

  it("supports every documented modifier", () => {
    expect(isModifierHeld(held({ ctrlKey: true }), ["ctrl"])).toBe(true);
    expect(isModifierHeld(held({ metaKey: true }), ["meta"])).toBe(true);
    expect(isModifierHeld(held({ shiftKey: true }), ["shift"])).toBe(true);
    expect(isModifierHeld(held({}), ["ctrl"])).toBe(false);
    expect(isModifierHeld(held({}), ["meta"])).toBe(false);
    expect(isModifierHeld(held({}), ["shift"])).toBe(false);
  });
});
