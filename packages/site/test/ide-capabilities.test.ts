import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import {
  BEGIN,
  END,
  PAGES,
  capabilitiesOf,
  main,
  renderRows,
} from "../scripts/ide-capabilities.mjs";
import { between } from "../scripts/blocks.mjs";
import fixture from "./fixtures/capabilities.json" with { type: "json" };

const tag = "v" + fixture.version;
let folder: string | undefined;
afterEach(() => {
  if (folder) rmSync(folder, { recursive: true, force: true });
  folder = undefined;
});

function pages() {
  folder = mkdtempSync(join(tmpdir(), "ide-capabilities-"));
  const record = join(folder, "capabilities.json");
  writeFileSync(record, JSON.stringify(fixture));
  for (const { file } of PAGES) {
    mkdirSync(join(folder, file, ".."), { recursive: true });
    writeFileSync(
      join(folder, file),
      readFileSync(new URL("../public/" + file.replaceAll("\\", "/"), import.meta.url)),
    );
  }
  return { dir: folder, record };
}

it("uses the full bilingual record of the selected release", () => {
  const result = capabilitiesOf(fixture, tag);
  expect(result).toHaveProperty("record");
  if ("reason" in result) throw new Error(result.reason);
  const record = result.record;
  expect(renderRows(record, "en")).toContain("Mobile companion");
  const spanish = renderRows(record, "es");
  expect(spanish).toContain("Compañero móvil");
  expect(spanish).toContain("Todavía no");

  const changed = structuredClone(record);
  changed.capabilities[0]!.name.es = "<script>&";
  expect(renderRows(changed, "es")).toContain("&lt;script&gt;&amp;");
});

it("rejects a mismatched tag, unknown state, duplicate id or missing translation", () => {
  const [first, ...others] = fixture.capabilities;
  const modified = [
    { ...first!, state: "unsupported" },
    { ...first!, state: "constructor" },
    { ...first!, note: { en: "Only English" } },
    { ...first!, id: others[0]!.id },
  ];
  expect(capabilitiesOf(fixture, "v1.2.3")).toHaveProperty("reason");
  for (const replacement of modified) {
    expect(
      capabilitiesOf({ ...fixture, capabilities: [replacement, ...others] }, tag),
    ).toHaveProperty("reason");
  }
});

function cells(html: string) {
  const block = html.slice(html.indexOf(BEGIN) + BEGIN.length, html.indexOf(END));
  return [...block.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((row) =>
    [...row[1]!.matchAll(/<td>([\s\S]*?)<\/td>/g)].map((cell) =>
      cell[1]!
        .replace(/<span class="sym" aria-hidden="true">[^<]*<\/span>/g, "")
        .replace(/<[^>]+>/g, "")
        .replace(/\s+/g, " ")
        .trim(),
    ),
  );
}

it("paints the same cells as the committed pages in both languages", () => {
  const { dir, record } = pages();
  const before = PAGES.map(({ file }) => cells(readFileSync(join(dir, file), "utf8")));
  expect(main(dir, record, tag)).toBe(0);
  const after = PAGES.map(({ file }) => cells(readFileSync(join(dir, file), "utf8")));
  expect(after).toEqual(before);
  expect(after.map((table) => table.length)).toEqual([4, 4]);
});

it("keeps both committed pages for unreadable JSON, but rejects missing markers", () => {
  const { dir, record } = pages();
  const english = join(dir, "ide", "index.html");
  const spanish = join(dir, "es", "ide", "index.html");
  const before = readFileSync(english, "utf8");
  writeFileSync(record, "not json");
  const log = () => {};
  expect(main(dir, record, tag, log)).toBe(0);
  expect(readFileSync(english, "utf8")).toBe(before);
  const duplicate = readFileSync(spanish, "utf8").replace(END, END + END);
  writeFileSync(spanish, duplicate);
  expect(main(dir, record, tag, log)).toBe(1);
  expect(readFileSync(english, "utf8")).toBe(before);
  expect(readFileSync(spanish, "utf8")).toBe(duplicate);
  expect(between(END + BEGIN, BEGIN, END, "table")).toBeUndefined();
});
