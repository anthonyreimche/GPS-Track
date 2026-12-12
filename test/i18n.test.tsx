// GPS Track in the interface's language (Safelight 3.2.11, #326). Its text is
// keyed by the English: the panel reads it through api.i18n, and what it
// registers (the panel's title, Preferences ▸ GPS Track) Safelight translates
// under the same keys. Every locale file translates every key the extension
// shows; en.json holds only the English plural forms.

import * as React from "react";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import manifest from "../safelight.json";
import { activate, deactivate } from "../src/index";
import { previewText, targetsText, TrackPanel } from "../src/TrackPanel";
import { createHarness, flush, photo, type Harness, type Message } from "./harness";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LOCALES = join(ROOT, "locales");
const TRANSLATIONS = manifest.languages.available.filter((code) => code !== "en");
const locale = (code: string): Record<string, Message> => JSON.parse(readFileSync(join(LOCALES, `${code}.json`), "utf8"));

const placeholders = (message: Message) => {
  const texts = typeof message === "string" ? [message] : Object.values(message).filter((t) => t !== undefined);
  return [...new Set(texts.flatMap((text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1])))].sort();
};

const T0 = Date.UTC(2024, 5, 1, 10, 0, 0);
const MIN = 60_000;
const local = (ms: number) => {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}:${p(d.getMonth() + 1)}:${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};
const GPX = `<gpx version="1.1"><trk><name>Walk</name><trkseg>
  <trkpt lat="48.0" lon="2.0"><time>${new Date(T0).toISOString()}</time></trkpt>
  <trkpt lat="48.1" lon="2.1"><time>${new Date(T0 + 10 * MIN).toISOString()}</time></trkpt>
</trkseg></trk></gpx>`;

afterEach(() => {
  cleanup();
  deactivate();
});

function open(language?: { language: string; messages: Record<string, Message> }, readFile?: (file: File) => Promise<string>): Harness {
  const h = createHarness({ photos: [photo({ id: "in", exif: { dateTimeOriginal: local(T0 + 5 * MIN) } }), photo({ id: "none" })], ...language });
  activate(h.api);
  render(<TrackPanel readFile={readFile ?? (async () => GPX)} />);
  return h;
}

async function pick(name = "walk.gpx") {
  fireEvent.change(screen.getByLabelText(/./, { selector: "input[type=file]" }), { target: { files: [new File(["x"], name)] } });
  await flush();
}

/** Every key GPS Track shows: what it registers, and what its panel asks for
 *  in every state it has. */
async function shownKeys(): Promise<Set<string>> {
  const keys = new Set<string>([manifest.name]);
  const asked: Set<string>[] = [];

  const h = open();
  asked.push(h.asked);
  for (const p of h.panels) keys.add(p.title);
  for (const s of h.settings) {
    if (s.title) keys.add(s.title);
    for (const f of s.fields) {
      keys.add(f.label);
      if (f.hint) keys.add(f.hint);
    }
  }
  await pick();
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));
  await flush();
  fireEvent.change(screen.getByLabelText("Camera clock offset"), { target: { value: "abc" } });
  fireEvent.click(screen.getByRole("button", { name: "Clear" }));
  act(() => h.catalog.setState({ selectedIds: new Set(["in"]) }));
  previewText({ matched: 1, unmatched: 3, noTime: 1, outside: 1, gap: 1 }, 2);
  previewText({ matched: 1, unmatched: 0, noTime: 0, outside: 0, gap: 0 });
  targetsText(1, 0);
  cleanup();
  deactivate();

  for (const text of ["<gpx", "<gpx></gpx>"]) {
    asked.push(open(undefined, async () => text).asked);
    await pick();
    cleanup();
    deactivate();
  }
  asked.push(open(undefined, async () => Promise.reject(new Error("disk"))).asked);
  await pick();

  for (const set of asked) for (const k of set) keys.add(k);
  return keys;
}

describe("GPS Track in other languages", () => {
  it("declares the languages it ships, and needs the Safelight that reads them", () => {
    const files = readdirSync(LOCALES).map((f) => f.replace(/\.json$/, "")).sort();
    expect([...manifest.languages.available].sort()).toEqual(files);
    expect(manifest.minAppVersion).toBe("3.2.11");
  });

  it("translates every key it shows, in every language, with the same placeholders", async () => {
    const keys = [...(await shownKeys())].sort();
    for (const code of TRANSLATIONS) {
      const table = locale(code);
      expect(keys.filter((k) => !(k in table)), `${code} is missing`).toEqual([]);
      expect(Object.keys(table).filter((k) => !keys.includes(k)), `${code} has unused`).toEqual([]);
      for (const k of keys) expect(placeholders(table[k]), `${code} ${k}`).toEqual(placeholders(k));
    }
    const en = locale("en");
    expect(Object.keys(en).filter((k) => !keys.includes(k)), "en has unused").toEqual([]);
    for (const [k, message] of Object.entries(en)) {
      expect(typeof message, `en ${k} is a plural message`).toBe("object");
      expect(placeholders(message), `en ${k}`).toEqual(placeholders(k));
    }
  });

  it("previews and tags in the language in use, with its plural forms", async () => {
    const fr = locale("fr");
    open({ language: "fr", messages: fr });
    await pick();
    expect(screen.getByText("Cibles : 2 photos sans position dans la vue")).toBeTruthy();
    expect(screen.getByText("Associées : 1 · Non associées : 1 (sans heure de prise de vue : 1)")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: fr.Apply as string }));
    await flush();
    expect(screen.getByText("1 photo géolocalisée.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Annuler la géolocalisation de 1 photo depuis la trace" })).toBeTruthy();
  });

  it("names the targets in English with their singular form", () => {
    const h = createHarness();
    activate(h.api);
    expect(targetsText(1, 0)).toBe("Targets: 1 selected photo");
  });
});
