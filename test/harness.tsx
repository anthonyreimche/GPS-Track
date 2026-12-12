import * as React from "react";
import { create } from "zustand";
import type {
  ActiveIdState,
  AppStore,
  ButtonProps,
  CatalogPhoto,
  CatalogState,
  FieldProps,
  GridFilterContribution,
  GridMenuItemContribution,
  KeyActionContribution,
  ModuleContribution,
  NumberInputProps,
  PanelContribution,
  RowProps,
  SafelightAPI,
  SectionProps,
  SettingsContribution,
  SlotContribution,
  StackProps,
  StylesheetContribution,
  TextInputProps,
  TextProps,
  ThumbnailProps,
  ToggleProps,
  UIKit,
  UIState,
  UITokens,
} from "../src/safelight";
import { act } from "@testing-library/react";
import { createFakeVariables, type FakeVariables } from "./fake-variables";
import english from "../locales/en.json";

/** A plural message: one text per plural category, picked by `count`. */
export type Message = string | ({ other: string } & Partial<Record<Intl.LDMLPluralRule, string>>);

/** Fills `{name}` placeholders and picks a plural form the way core does. */
function format(message: Message, values: Readonly<Record<string, string | number>> | undefined, language: string): string {
  const count = values?.count;
  const text =
    typeof message === "string"
      ? message
      : (typeof count === "number" ? message[new Intl.PluralRules(language).select(count)] : undefined) ?? message.other;
  return text.replace(/\{(\w+)\}/g, (token, name: string) => (values?.[name] === undefined ? token : String(values[name])));
}

export function photo(over: Partial<CatalogPhoto> & { id: string }): CatalogPhoto {
  return {
    filename: `${over.id}.NEF`,
    relPath: `${over.id}.NEF`,
    folder: "",
    directoryHandle: null,
    fileHandle: null,
    thumbnailBlob: null,
    thumbnailUrl: null,
    width: 6000,
    height: 4000,
    fileSize: 0,
    mimeType: "image/x-nikon-nef",
    rating: 0,
    colorLabel: "none",
    flag: "none",
    rotation: 0,
    keywords: [],
    dateCreated: 0,
    dateImported: 0,
    exif: {},
    ...over,
  };
}

/** A photo at a location; `t` is the EXIF capture string. */
export function located(id: string, lat: number, lon: number, t?: string): CatalogPhoto {
  return photo({ id, exif: { gpsLatitude: lat, gpsLongitude: lon, ...(t ? { dateTimeOriginal: t } : {}) } });
}

export async function flush(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

const Button = ({ children, onClick, disabled, title, "aria-label": ariaLabel, active, type = "button" }: ButtonProps) => (
  <button type={type} onClick={onClick} disabled={disabled} title={title} aria-label={ariaLabel} aria-pressed={active}>
    {children}
  </button>
);
const Toggle = ({ checked, onChange, label, ariaLabel }: ToggleProps) => (
  <label>
    <input type="checkbox" checked={checked} aria-label={ariaLabel} onChange={(e) => onChange(e.target.checked)} />
    {label}
  </label>
);
const NumberInput = ({ value, onChange, title, "aria-label": ariaLabel }: NumberInputProps) => (
  <input type="number" value={value} title={title} aria-label={ariaLabel} onChange={(e) => onChange(Number(e.target.value))} />
);
const TextInput = ({ value, onChange, placeholder, title, "aria-label": ariaLabel, autoFocus }: TextInputProps) => (
  <input value={value} placeholder={placeholder} title={title} aria-label={ariaLabel} autoFocus={autoFocus} onChange={(e) => onChange(e.target.value)} />
);
const Field = ({ label, hint, children }: FieldProps) => (
  <div>
    {label != null && <span>{label}</span>}
    {children}
    {hint != null && <p>{hint}</p>}
  </div>
);
const Section = ({ title, right, children }: SectionProps) => (
  <section>
    <h3>{title}</h3>
    {right}
    {children}
  </section>
);
const Row = ({ children }: RowProps) => <div>{children}</div>;
const Stack = ({ children, style }: StackProps) => <div style={style}>{children}</div>;
const Text = ({ tone = "primary", size = "sm", role, title, children }: TextProps) => (
  <span data-kit="text" data-tone={tone} data-size={size} role={role} title={title}>
    {children}
  </span>
);

type FakeUi = Pick<UIKit, "Button" | "Toggle" | "NumberInput" | "TextInput" | "Field" | "Section" | "Row" | "Stack" | "Text"> & {
  tokens: Partial<Record<keyof UITokens, string>>;
};

const ui: FakeUi = {
  Button,
  Toggle,
  NumberInput,
  TextInput,
  Field,
  Section,
  Row,
  Stack,
  Text,
  tokens: {
    surface0: "#525252",
    surface1: "#5e5e5e",
    surface2: "#666666",
    surface3: "#707070",
    surface4: "#7a7a7a",
    border: "#3b3b3b",
    textPrimary: "#f0f0f0",
    textSecondary: "#c4c4c4",
    textMuted: "#9c9c9c",
    accent: "#4a90d9",
    fontMono: "monospace",
  },
};

const Thumbnail = React.memo(({ photo: p, selected, active, onClick, onDoubleClick, onContextMenu, onDragStart }: ThumbnailProps) => (
  <div
    data-photo-id={p.id}
    data-selected={selected}
    data-active={active}
    draggable={!!onDragStart}
    onClick={(e) => onClick(p.id, e)}
    onDoubleClick={onDoubleClick ? () => onDoubleClick(p.id) : undefined}
    onContextMenu={onContextMenu ? (e) => onContextMenu(p.id, e) : undefined}
    onDragStart={onDragStart ? (e) => onDragStart(p.id, e) : undefined}
  >
    {p.filename}
  </div>
));

export interface Harness {
  api: SafelightAPI;
  modules: ModuleContribution[];
  panels: PanelContribution[];
  keybindings: KeyActionContribution[];
  gridFilters: Map<string, GridFilterContribution>;
  /** Every registerGridFilter call's id, in order (re-registrations included). */
  filterRegistrations: string[];
  menuItems: GridMenuItemContribution[];
  settings: SettingsContribution[];
  stylesheets: StylesheetContribution[];
  slots: SlotContribution[];
  navigations: string[];
  requested: string[];
  relocated: CatalogPhoto[][];
  values: Map<string, unknown>;
  catalog: AppStore<CatalogState>;
  theme: AppStore<ActiveIdState>;
  contextMenus: string[];
  variables: FakeVariables;
  /** Every key the extension asked api.i18n for, in any language. */
  asked: Set<string>;
}

type FakeCatalogState = Pick<
  CatalogState,
  "photos" | "selectedIds" | "activePhotoId" | "select" | "toggleSelect" | "selectRange" | "setActivePhoto" | "setRating" | "relocatePhotos"
>;

type FakeApi = Pick<
  SafelightAPI,
  | "version"
  | "extensionId"
  | "react"
  | "registerModule"
  | "registerPanel"
  | "registerKeybinding"
  | "registerGridFilter"
  | "registerGridMenuItem"
  | "registerSettings"
  | "registerStylesheet"
  | "registerSlot"
  | "settings"
  | "variables"
  | "i18n"
> & {
  ui: FakeUi;
  components: Pick<SafelightAPI["components"], "Thumbnail">;
  stores: Pick<SafelightAPI["stores"], "create" | "useCatalogStore" | "useUIStore" | "useThemeStore">;
  navigation: Pick<SafelightAPI["navigation"], "goTo">;
  catalog: Pick<SafelightAPI["catalog"], "useVisiblePhotos" | "usePhotoActions" | "useCullingShortcuts" | "requestThumbnail">;
};

/** `messages`: the language's table; English reads en.json's plural forms. */
export function createHarness(
  opts: { photos?: CatalogPhoto[]; variables?: FakeVariables; extensionId?: string; language?: string; messages?: Record<string, Message> } = {},
): Harness {
  const variables = opts.variables ?? createFakeVariables();
  const language = opts.language ?? "en";
  const messages: Record<string, Message> = opts.messages ?? english;
  const asked = new Set<string>();
  const t = (key: string, values?: Readonly<Record<string, string | number>>): string => {
    asked.add(key);
    return format(messages[key] ?? key, values, language);
  };
  const h = {
    modules: [] as ModuleContribution[],
    panels: [] as PanelContribution[],
    keybindings: [] as KeyActionContribution[],
    gridFilters: new Map<string, GridFilterContribution>(),
    filterRegistrations: [] as string[],
    menuItems: [] as GridMenuItemContribution[],
    settings: [] as SettingsContribution[],
    stylesheets: [] as StylesheetContribution[],
    slots: [] as SlotContribution[],
    navigations: [] as string[],
    requested: [] as string[],
    relocated: [] as CatalogPhoto[][],
    values: new Map<string, unknown>(),
    contextMenus: [] as string[],
  };
  const listeners = new Set<(key: string, value: unknown) => void>();

  // select, toggleSelect and selectRange follow core's catalogue store
  // (src/state/catalog-store.ts), minus its cross-window broadcasts.
  const fakeCatalog = create<FakeCatalogState>((set, get) => ({
    photos: opts.photos ?? [],
    selectedIds: new Set<string>(),
    activePhotoId: null,
    select: (id) => set({ selectedIds: new Set([id]), activePhotoId: id }),
    toggleSelect: (id) => {
      const { selectedIds, activePhotoId } = get();
      const next = new Set(selectedIds);
      if (!next.has(id)) {
        next.add(id);
        set({ selectedIds: next, activePhotoId: id });
        return;
      }
      next.delete(id);
      const active = activePhotoId === id ? ([...next].pop() ?? null) : activePhotoId;
      set({ selectedIds: next, activePhotoId: active });
    },
    selectRange: (id, orderedIds) => {
      const { photos, activePhotoId, selectedIds } = get();
      if (!activePhotoId) {
        set({ selectedIds: new Set([id]), activePhotoId: id });
        return;
      }
      const order = orderedIds ?? photos.map((p) => p.id);
      const a = order.indexOf(activePhotoId);
      const b = order.indexOf(id);
      if (a === -1 || b === -1) return;
      const [lo, hi] = a < b ? [a, b] : [b, a];
      set({ selectedIds: new Set([...selectedIds, ...order.slice(lo, hi + 1)]) });
    },
    setActivePhoto: (id) => set({ activePhotoId: id }),
    setRating: async (id, rating) =>
      set((s) => ({ photos: s.photos.map((p) => (p.id === id ? { ...p, rating } : p)) })),
    relocatePhotos: async (updated) => {
      h.relocated.push(updated);
      const byId = new Map(updated.map((p) => [p.id, p] as const));
      set((s) => ({ photos: s.photos.map((p) => byId.get(p.id) ?? p) }));
    },
  }));
  const catalog = fakeCatalog as unknown as AppStore<CatalogState>;
  const theme = create<ActiveIdState>(() => ({ activeId: "core.neutral" }));
  const uiStore = create<Pick<UIState, "activeModule" | "detached">>(() => ({ activeModule: "map", detached: new Set<string>() }));

  const fake: FakeApi = {
    version: 1,
    extensionId: opts.extensionId ?? "gps-track",
    react: React,
    registerModule: (c) => void h.modules.push(c),
    registerPanel: (c) => void h.panels.push(c),
    registerKeybinding: (c) => void h.keybindings.push(c),
    registerGridFilter: (c) => {
      h.gridFilters.set(c.id, c);
      h.filterRegistrations.push(c.id);
    },
    registerGridMenuItem: (c) => void h.menuItems.push(c),
    registerSettings: (c) => void h.settings.push(c),
    registerStylesheet: (c) => void h.stylesheets.push(c),
    registerSlot: (c) => void h.slots.push(c),
    settings: {
      get: <T,>(key: string, fallback: T): T => (h.values.has(key) ? (h.values.get(key) as T) : fallback),
      set: (key, value) => {
        h.values.set(key, value);
        for (const l of listeners) l(key, value);
      },
      onChange: (cb) => {
        listeners.add(cb);
        return () => listeners.delete(cb);
      },
    },
    ui,
    components: { Thumbnail },
    stores: { create, useCatalogStore: catalog, useUIStore: uiStore as unknown as AppStore<UIState>, useThemeStore: theme },
    navigation: { goTo: (m) => void h.navigations.push(m) },
    catalog: {
      useVisiblePhotos: (options) => {
        const photos = catalog((s) => s.photos);
        const skip = new Set(options?.without ?? []);
        const filters = [...h.gridFilters.values()].filter((f) => !skip.has(f.id));
        return photos.filter((p) => filters.every((f) => f.test(p)));
      },
      usePhotoActions: () => ({
        // Like core's menu, right-clicking a photo outside the selection selects it.
        onContextMenu: (id) => {
          h.contextMenus.push(id);
          if (!catalog.getState().selectedIds.has(id)) catalog.getState().select(id);
        },
        overlays: null,
      }),
      useCullingShortcuts: () => {},
      requestThumbnail: (id) => void h.requested.push(id),
    },
    variables: variables.forExtension(opts.extensionId ?? "gps-track"),
    i18n: { t, useT: () => t, language: () => language, useLanguage: () => language, onChange: () => () => {} },
  };
  return { ...h, api: fake as unknown as SafelightAPI, variables, catalog, theme, asked };
}
