/**
 * Keyboard key that arms the inspector.
 */
export type InspectorKey = "alt" | "ctrl" | "meta" | "shift";

/**
 * What a modifier + left click does.
 *
 * - `component`: open the nearest component usage site (the JSX element that
 *   renders the component the user clicked). Falls back to the clicked
 *   element's own JSX site when the click lands inside a route component.
 * - `element`: open the clicked element's own JSX site.
 * - `menu`: open the component chain picker instead of opening a file.
 */
export type TabToComponentsOpenMode = "component" | "element" | "menu";

/**
 * One action of the modifier + left-click picker.
 *
 * - `open`: open the source location in the configured editor (the pre-0.4
 *   behavior).
 * - `open-code`: open it in VS Code on the dev-server machine.
 * - `open-cursor`: open it in Cursor on the dev-server machine.
 * - `open-webstorm`: open it in WebStorm on the dev-server machine.
 * - `open-trae`: open it in Trae on the dev-server machine.
 * - `open-winc`: open it in Winc on the dev-server machine.
 * - `open-rscode`: open it in RSCode on the dev-server machine.
 * - `copy-file`: copy the bare file name, e.g. `MyBox.tsx`.
 * - `copy-path`: copy the project-relative path, e.g. `app/components/MyBox.tsx`.
 * - `copy-full-path`: copy the absolute path, e.g. `D:/proj/app/components/MyBox.tsx`.
 * - `copy-location`: copy `path:line:column`.
 * - `copy-ai-context`: copy a small markdown context block (target element,
 *   source location and component chain) for pasting into an AI coding tool.
 * - `copy-mention`: copy an agent-friendly `@path:line:column` mention.
 * - `copy-markdown`: copy an inline markdown reference (`` `<Name />` — `path:line:column` ``).
 * - `copy-chain`: copy the component chain (`App > Card > Button`).
 *
 * The `open-*` actions are independent of the `editor` option: each one always
 * launches its own IDE, so one picker can offer several editors at once.
 */
export type TabToComponentsClickAction =
  | "open"
  | "open-code"
  | "open-cursor"
  | "open-webstorm"
  | "open-trae"
  | "open-winc"
  | "open-rscode"
  | "copy-file"
  | "copy-path"
  | "copy-full-path"
  | "copy-location"
  | "copy-ai-context"
  | "copy-mention"
  | "copy-markdown"
  | "copy-chain";

/** Actions shown by default: open the editor, copy the file name or full path. */
export const DEFAULT_CLICK_ACTIONS: readonly TabToComponentsClickAction[] = [
  "open",
  "copy-file",
  "copy-full-path",
];

/**
 * Icons a {@link TabToComponentsCustomAction} can use. This is the subset of the
 * overlay's menu icons that makes sense for a copy row.
 */
export type TabToComponentsActionIcon =
  | "copy-file"
  | "copy-path"
  | "copy-full-path"
  | "copy-location"
  | "component"
  | "sparkles"
  | "at"
  | "markdown";

/** Every icon `customActions[].icon` accepts. */
export const CUSTOM_ACTION_ICONS: readonly TabToComponentsActionIcon[] = [
  "copy-file",
  "copy-path",
  "copy-full-path",
  "copy-location",
  "component",
  "sparkles",
  "at",
  "markdown",
];

/**
 * Every `{placeholder}` a custom action's `copy` template can expand. Unknown
 * tokens are left untouched so a template can still contain literal braces.
 */
export const CUSTOM_ACTION_PLACEHOLDERS = [
  "file",
  "absPath",
  "name",
  "line",
  "column",
  "location",
  "chain",
] as const;

/** One placeholder a custom action template can expand. */
export type TabToComponentsCustomActionPlaceholder =
  (typeof CUSTOM_ACTION_PLACEHOLDERS)[number];

/**
 * A team-defined copy row appended to the source action picker after the
 * built-in `clickActions` rows.
 *
 * The template runs in the browser and is expanded from the clicked element's
 * source marker (and its component chain); it never reaches the dev server, so
 * it cannot open files or run commands.
 */
export interface TabToComponentsCustomAction {
  /** Stable id, unique per config; rendered as `data-action="custom:<id>"`. */
  id: string;
  /** Row label in the picker. */
  label: string;
  /**
   * Clipboard template. Supports `{file}`, `{absPath}`, `{name}`, `{line}`,
   * `{column}`, `{location}` and `{chain}`.
   */
  copy: string;
  /** Optional row icon; defaults to `copy-location`. */
  icon?: TabToComponentsActionIcon;
}

/**
 * Color theme of the overlay UI.
 *
 * - `dark` (default): the original blue-on-black overlay.
 * - `light`: a blue-on-white overlay for light apps and screenshots.
 */
export type TabToComponentsTheme = "dark" | "light";

/**
 * How much of the cursor crosshair ruler the overlay draws.
 *
 * - `both`: the vertical line at the cursor x and the horizontal line at the
 *   cursor y, each with its viewport coordinate.
 * - `x`: only the vertical line, with the x coordinate at the top.
 * - `y`: only the horizontal line, with the y coordinate on the left.
 *
 * Coordinates are rounded viewport CSS pixels.
 */
export type TabToComponentsCrosshairMode = "both" | "x" | "y";

/**
 * Unit of the coordinates shown in the crosshair ruler pills.
 *
 * - `px` (default): rounded viewport CSS pixels.
 * - `cm`, `mm`, `in`: physical units derived from the CSS reference pixel
 *   (`1in = 96px`), independent of the device pixel ratio.
 * - `rem`: the document root font size.
 *
 * The lines themselves always track the pointer in CSS pixels; only the
 * readout changes.
 */
export type TabToComponentsCrosshairUnit = "px" | "cm" | "mm" | "in" | "rem";

/**
 * One crosshair unit, or an ordered list of units shown together in the pills,
 * e.g. `["px", "cm"]`. Order is preserved and duplicates are dropped.
 */
export type TabToComponentsCrosshairUnitSelection =
  | TabToComponentsCrosshairUnit
  | readonly TabToComponentsCrosshairUnit[];

/**
 * A source location the dev server should open in the editor.
 * Emitted by the browser runtime, consumed by the editor launcher.
 */
export interface EditorTarget {
  /** Absolute file path. */
  file: string;
  /** 1-based line number. */
  line: number;
  /** 1-based column number. */
  column: number;
}

/** Fully custom way of opening a location (runs in the dev server process). */
export type EditorLauncher = (target: EditorTarget) => void | Promise<void>;

/** Explicit command + arguments; `{file}`, `{line}` and `{column}` placeholders are expanded. */
export interface EditorCommandConfig {
  command: string;
  args?: readonly string[];
}

/**
 * Which editor should open a source location.
 *
 * - `"cursor"`, `"code"`, `"trae"`, `"webstorm"`, `"winc"`, `"rscode"`,
 *   `"subl"`, `"zed"`, `"vim"`, … use a built-in preset (the list lives in
 *   the README).
 * - `"auto"` hands the request back to Vite's built-in `/__open-in-editor`
 *   endpoint, which auto-detects the running editor and honours
 *   `LAUNCH_EDITOR`.
 * - Any other command name is launched as `<command> <file>:<line>:<column>`.
 * - A string containing spaces or `{file}`/`{line}`/`{column}` placeholders is a
 *   command template, e.g. `"my-ide --goto {file}:{line}:{column}"`.
 * - The object form gives full control over arguments.
 * - The function form runs whatever code you want in the dev server process.
 *
 * @default "code" — VS Code is used when no `editor` is configured.
 */
export type EditorOption = string | EditorCommandConfig | EditorLauncher;

export interface TabToComponentsOptions {
  /**
   * Modifier key(s) that arm the inspector.
   * @default "alt"
   */
  keyboard?: InspectorKey | InspectorKey[];

  /**
   * What a modifier + left click opens.
   * @default "component"
   */
  open?: TabToComponentsOpenMode;

  /**
   * Actions offered by the modifier + left-click picker, in order. By default
   * the picker offers `"open"`, `"copy-file"` and `"copy-full-path"` so the
   * developer can jump to the editor, copy `MyBox.tsx`, or copy
   * `D:/proj/app/components/MyBox.tsx`. Pass a single action (or
   * `clickActions: "open"`) to skip the picker and keep the instant-open
   * behavior.
   *
   * Ignored when `open: "menu"` is used: that mode keeps the component chain
   * picker on left click.
   *
   * @default ["open", "copy-file", "copy-full-path"]
   */
  clickActions?: TabToComponentsClickAction | TabToComponentsClickAction[];

  /**
   * Extra copy rows appended to the source action picker, after the built-in
   * `clickActions` rows. Each row expands a clipboard template in the browser,
   * so it is copy-only: it cannot open files or run commands.
   *
   * Templates support `{file}`, `{absPath}`, `{name}`, `{line}`, `{column}`,
   * `{location}` and `{chain}`; unknown `{tokens}` are left untouched.
   * @default []
   */
  customActions?: readonly TabToComponentsCustomAction[];

  /**
   * Show the component chain picker on modifier + right click.
   * @default true
   */
  menu?: boolean;

  /**
   * Color theme of the overlay, its labels, menus and toasts.
   *
   * The overlay is dark by default, matching the original design. Pass
   * `"light"` for a light app: blue accents become darker for contrast and the
   * surfaces turn white.
   * @default "dark"
   */
  theme?: TabToComponentsTheme;

  /**
   * Draw a crosshair ruler that follows the pointer: a 1px vertical line with
   * the cursor `x` pill at the top, and a 1px horizontal line with the cursor
   * `y` pill on the left.
   *
   * - `false` (default): no ruler.
   * - `true`: same as `"both"`.
   * - `"both"`: both lines and both pills.
   * - `"x"`: the vertical line and the `x` pill only.
   * - `"y"`: the horizontal line and the `y` pill only.
   *
   * The ruler is only visible while every key in `keyboard` is held: pressing
   * the modifier reveals it at the last pointer position, releasing it hides
   * it. It needs the browser runtime (`overlay: "all" | "entry"`), and it also
   * hides itself when the pointer leaves the window, on window blur and while
   * a picker is open.
   * @default false
   */
  crosshair?: TabToComponentsCrosshairMode | boolean;

  /**
   * Unit of the coordinates shown in the crosshair ruler pills: `"px"`
   * (default), `"cm"`, `"mm"`, `"in"` or `"rem"`. Pass an array such as
   * `["px", "cm"]` to show several units in the same pill, in that order.
   *
   * Physical units use the CSS reference pixel (`1in = 96px`), so they match
   * design tools rather than the physical screen size. `"rem"` uses the
   * document root font size (16px unless the page changes it). Only the pills
   * change: the lines still follow the pointer in CSS pixels.
   * @default "px"
   */
  crosshairUnit?: TabToComponentsCrosshairUnitSelection;

  /**
   * CSS color of the crosshair ruler lines and the coordinate pill
   * backgrounds, e.g. `"#ff3355"`, `"rgb(255 51 85)"` or `"tomato"`. Accepts
   * hex, `rgb()`/`hsl()`/`hwb()`/`lab()`/`lch()`/`oklab()`/`oklch()`/
   * `color()`, and named colors. Invalid values are ignored. When omitted, the
   * current theme's line color and pill background are used.
   * @default undefined (theme color)
   */
  crosshairLineColor?: string;

  /**
   * CSS color of the crosshair pill text, using the same formats as
   * `crosshairLineColor`. Invalid values are ignored. When omitted, the
   * current theme's pill text color is used.
   * @default undefined (theme color)
   */
  crosshairTextColor?: string;

  /**
   * Key that drops a measurement point at the pointer while the crosshair is
   * visible. Accepts one letter or digit, case-insensitive.
   *
   * Each new point is joined to the previous point only, and every segment is
   * labelled with its length in the configured `crosshairUnit`. Releasing the
   * `keyboard` modifier clears all points. `"z"` by default.
   * @default "z"
   */
  crosshairPointKey?: string;

  /**
   * How the client runtime gets into the page. `all` injects a side-effect
   * import into every client module, which works for every framework
   * (including React Router framework mode, which never calls
   * `transformIndexHtml`). `entry` only injects it into `entry.client.*`
   * modules. `false` disables the client runtime entirely.
   * @default "all"
   */
  overlay?: "all" | "entry" | false;

  /**
   * Also annotate server-rendered markup. Keeping this on means the markers
   * are present in the SSR HTML, making the client props and the server markup
   * identical during hydration.
   * @default true
   */
  ssr?: boolean;

  /**
   * Only instrument files whose project-root-relative path matches.
   * `node_modules`, `dist`, `build` and `.react-router` are always excluded.
   */
  include?: RegExp | RegExp[];

  /**
   * Skip files whose project-root-relative path matches.
   */
  exclude?: RegExp | RegExp[];

  /**
   * Which editor opens a source location.
   *
   * Defaults to **VS Code** (`"code"`): the plugin launches `code` on the
   * dev-server machine. Pass `"cursor"`, `"trae"`, `"webstorm"`, `"winc"`,
   * `"rscode"`, … for a preset, any command name, a command template,
   * `{ command, args }`, a launcher function, or `"auto"` to go back to Vite's
   * auto-detection / `LAUNCH_EDITOR`.
   *
   * @default "code"
   */
  editor?: EditorOption;

  /**
   * Path of the editor endpoint, relative to the Vite `base`.
   * Defaults to `__ttc/open-in-editor` (the plugin's own endpoint), or to
   * Vite's `__open-in-editor` when `editor: "auto"` is used.
   */
  editorEndpoint?: string;

  /**
   * Log the plugin banner and one-time warnings to the terminal.
   * @default true
   */
  log?: boolean;
}

export interface ResolvedOptions {
  keyboard: InspectorKey[];
  open: TabToComponentsOpenMode;
  clickActions: TabToComponentsClickAction[];
  customActions: TabToComponentsCustomAction[];
  menu: boolean;
  theme: TabToComponentsTheme;
  crosshair: TabToComponentsCrosshairMode | false;
  crosshairUnit: TabToComponentsCrosshairUnit[];
  crosshairLineColor?: string;
  crosshairTextColor?: string;
  crosshairPointKey: string;
  overlay: "all" | "entry" | false;
  ssr: boolean;
  include: RegExp[];
  exclude: RegExp[];
  editor: EditorOption;
  /** True when the user passed `editor`; false when it came from the default. */
  editorExplicit: boolean;
  editorEndpoint?: string;
  log: boolean;
}

/**
 * The shape the plugin injects as `globalThis.__TTC_CONFIG__`.
 * Keep this in sync with `src/client/config.ts`.
 */
export interface ClientConfig {
  version: string;
  root: string;
  base: string;
  keyboard: InspectorKey[];
  open: TabToComponentsOpenMode;
  clickActions: TabToComponentsClickAction[];
  /** Omitted from the injected JSON when no custom actions are configured. */
  customActions?: TabToComponentsCustomAction[];
  menu: boolean;
  theme: TabToComponentsTheme;
  /** Omitted from the injected JSON when the crosshair is disabled. */
  crosshair?: TabToComponentsCrosshairMode;
  /** Omitted from the injected JSON when it is the default (`["px"]`). */
  crosshairUnit?: TabToComponentsCrosshairUnitSelection;
  /** Omitted from the injected JSON when unset; defaults to the theme color. */
  crosshairLineColor?: string;
  /** Omitted from the injected JSON when unset; defaults to the theme color. */
  crosshairTextColor?: string;
  /** Omitted from the injected JSON when it is the default (`"z"`). */
  crosshairPointKey?: string;
  editorEndpoint: string;
}

export const MARKER_ATTR = "data-ttc";
export const NAME_ATTR = "data-ttc-name";
