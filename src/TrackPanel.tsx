// Import a GPX track, set the camera-clock offset and the gap limit, preview
// how many photos would be placed, and apply. Targets are the current
// selection, else every untagged photo the Library shows; already-tagged
// photos are touched only behind the Overwrite toggle. The loaded track is
// shared with this panel in every window and drawn on the Map when it is
// installed (state.ts).

import type { ChangeEvent } from "react";
import { correlate, summarize, type Summary } from "./correlate";
import { hasLocation } from "./geo";
import { applyPlacements, catalogDeps, trackLabel, undoLast } from "./geotag";
import { parseGpx, type GpxParse } from "./gpx";
import { formatOffset, parseOffset } from "./offset";
import { readSavedOffset, usePrefs, writeMaxGap, writeSavedOffset } from "./prefs";
import { React, api, ui } from "./rt";
import type { SafelightAPI } from "./safelight";
import { clearTrack, loadTrack } from "./state";
import { useTrackStore } from "./store";

/** Map's "Filter Library to map view" grid filter. It hides every photo
 *  without a location, so looking for untagged photos must leave it out.
 *  Naming an id nobody registered is a no-op, so this holds without Map. */
export const MAP_IN_VIEW_FILTER = "map.in-view";

export interface TrackPanelProps {
  /** The picked file's text; injectable so tests skip File.text(). */
  readFile?: (file: File) => Promise<string>;
}

type Translate = SafelightAPI["i18n"]["t"];

/** The text in the language in use, for callers outside a render. */
const translate: Translate = (key, values) => api.i18n.t(key, values);

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function targetsText(selectedCount: number, untaggedCount: number, t: Translate = translate): string {
  return selectedCount > 0
    ? t("Targets: {count} selected photos", { count: selectedCount })
    : t("Targets: {count} untagged photos in view", { count: untaggedCount });
}

/** `skipped`: selected photos left out because they already have a location
 *  and Overwrite is off. */
export function previewText(s: Summary, skipped = 0, t: Translate = translate): string {
  const reasons = [
    s.noTime > 0 ? t("{count} no capture time", { count: s.noTime }) : null,
    s.outside > 0 ? t("{count} outside the track", { count: s.outside }) : null,
    s.gap > 0 ? t("{count} across a gap", { count: s.gap }) : null,
  ].filter((r): r is string => r !== null);
  const counts = { matched: s.matched, unmatched: s.unmatched };
  const base =
    reasons.length > 0
      ? t("{matched} matched · {unmatched} unmatched ({reasons})", { ...counts, reasons: reasons.reduce((list, item) => t("{list}, {item}", { list, item })) })
      : t("{matched} matched · {unmatched} unmatched", counts);
  return skipped > 0 ? t("{summary} · {count} skipped (already located)", { summary: base, count: skipped }) : base;
}

export function trackSpan(start: number, end: number): string {
  const a = new Date(start);
  const b = new Date(end);
  const sameDay = a.toLocaleDateString() === b.toLocaleDateString();
  return `${a.toLocaleString()} – ${sameDay ? b.toLocaleTimeString() : b.toLocaleString()}`;
}

export function TrackPanel({ readFile = (f) => f.text() }: TrackPanelProps) {
  const prefs = usePrefs();
  const { track, file: trackFile } = useTrackStore((s) => s.loaded);
  const undo = useTrackStore((s) => s.undo);
  const top = undo[undo.length - 1];
  const catalog = api.stores.useCatalogStore;
  const photos = catalog((s) => s.photos);
  const selectedIds = catalog((s) => s.selectedIds);
  const visible = api.catalog.useVisiblePhotos({ without: [MAP_IN_VIEW_FILTER] });
  const [offsetText, setOffsetText] = React.useState(() => formatOffset(readSavedOffset(api.settings.get)));
  const [overwrite, setOverwrite] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement | null>(null);
  const t = api.i18n.useT();
  const { Button, Toggle, NumberInput, TextInput, Field, Section, Stack, Row, Text } = ui;

  const offsetSeconds = parseOffset(offsetText);
  const untagged = React.useMemo(() => visible.filter((p) => !hasLocation(p)), [visible]);
  const selected = React.useMemo(() => photos.filter((p) => selectedIds.has(p.id)), [photos, selectedIds]);
  const base = selected.length > 0 ? selected : untagged;
  const targets = React.useMemo(() => (overwrite ? base : base.filter((p) => !hasLocation(p))), [base, overwrite]);
  const skipped = base.length - targets.length;
  const maxGap = prefs.maxGapMinutes;
  const matches = React.useMemo(
    () => (track && offsetSeconds !== null ? correlate(targets, track, { offsetMs: offsetSeconds * 1000, maxGapMs: maxGap * 60_000 }) : []),
    [track, targets, offsetSeconds, maxGap],
  );
  const summary = React.useMemo(() => summarize(matches), [matches]);

  const onPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setMessage(null);
    let r: GpxParse;
    try {
      r = parseGpx(await readFile(file));
    } catch {
      setMessage(t("Could not read {name}.", { name: file.name }));
      return;
    }
    if (!r.ok) {
      setMessage(r.reason === "invalid-xml" ? t("{name} is not a GPX file.", { name: file.name }) : t("No timed track points in {name}.", { name: file.name }));
      return;
    }
    loadTrack(r.track, file.name);
  };

  const apply = async () => {
    if (!track || offsetSeconds === null) return;
    setBusy(true);
    setMessage(null);
    try {
      const placements = matches.flatMap((m) => (m.fix ? [{ id: m.id, fix: m.fix }] : []));
      const n = await applyPlacements(placements, trackLabel(placements.length), catalogDeps());
      writeSavedOffset(offsetSeconds);
      setMessage(t("Tagged {count} photos.", { count: n }));
    } catch (err) {
      setMessage(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const undoApply = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await undoLast();
    } catch (err) {
      setMessage(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack gap={10} style={{ padding: 8 }}>
      <Section
        title={t("Track file")}
        right={
          <Button size="sm" title={t("Import a .gpx file recorded while you shot")} onClick={() => fileRef.current?.click()}>
            {t("Import track…")}
          </Button>
        }
      >
        <input
          ref={fileRef}
          type="file"
          accept=".gpx,application/gpx+xml"
          aria-label={t("Import track")}
          style={{ display: "none" }}
          onChange={(e) => void onPick(e)}
        />
        {track ? (
          <Stack gap={6}>
            <Text tone="secondary">
              {t("{name} · {count} points · {span}", { name: track.name ?? trackFile ?? "", count: track.pointCount, span: trackSpan(track.start, track.end) })}
            </Text>
            <Row gap={6}>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  clearTrack();
                  setMessage(null);
                }}
              >
                {t("Clear")}
              </Button>
            </Row>
          </Stack>
        ) : (
          <Text tone="muted">{t("No track loaded.")}</Text>
        )}
      </Section>

      <Section title={t("Match by time")}>
        <Field label={t("Camera clock offset")}>
          <TextInput
            value={offsetText}
            onChange={setOffsetText}
            placeholder="±h:mm:ss"
            title={t("Added to each photo's capture time: the camera clock's error, plus the time-zone difference if the camera was set to another zone than this computer. A camera 5 minutes slow needs +0:05:00.")}
            aria-label={t("Camera clock offset")}
          />
          {offsetSeconds === null && <Text tone="secondary">{t("Offset must be ±h:mm:ss.")}</Text>}
        </Field>
        <Field label={t("Gap limit (minutes)")}>
          <NumberInput
            value={maxGap}
            min={1}
            max={120}
            step={1}
            onChange={writeMaxGap}
            title={t("Photos are not placed between two track points further apart than this.")}
            aria-label={t("Gap limit")}
          />
        </Field>
        <Toggle checked={overwrite} onChange={setOverwrite} label={t("Overwrite existing locations")} ariaLabel={t("Overwrite existing locations")} />
        <Text tone="secondary">{targetsText(selected.length, untagged.length, t)}</Text>
        {track && offsetSeconds !== null && <Text tone="secondary">{previewText(summary, skipped, t)}</Text>}
        <Row gap={6}>
          <Button size="sm" variant="primary" disabled={!track || offsetSeconds === null || summary.matched === 0 || busy} onClick={() => void apply()}>
            {t("Apply")}
          </Button>
          {top && (
            <Button size="sm" disabled={busy} title={t("Restore the locations these photos had before")} onClick={() => void undoApply()}>
              {t("Undo tagging {count} photos from the track", { count: top.previous.size })}
            </Button>
          )}
        </Row>
        {message && <Text tone="secondary">{message}</Text>}
      </Section>
    </Stack>
  );
}
