// Render an already attested capability record into the bilingual IDE pages.

import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { between, escape } from "./blocks.mjs";
import { PAGES } from "./ide-release.mjs";

export { PAGES };
export const BEGIN = "<!-- ide-capabilities -->";
export const END = "<!-- /ide-capabilities -->";

const STATES = {
  published: { style: "ok", symbol: "●", en: "Published", es: "Publicado" },
  "in-development": { style: "pending", symbol: "◔", en: "In development", es: "En desarrollo" },
  "not-yet": { style: "absent", symbol: "○", en: "Not yet", es: "Todavía no" },
};

/**
 * @typedef {{ en: string, es: string }} Words
 * @typedef {{ id: string, state: keyof typeof STATES, name: Words, note: Words }} Capability
 * @typedef {{ version: string, capabilities: Capability[] }} Record
 */

const hasText = (value) => typeof value === "string" && value.trim().length > 0;
const hasLanguages = (value) => hasText(value?.en) && hasText(value?.es);

/**
 * Rejects the whole record when an entry or its version is invalid.
 * @param {unknown} json
 * @param {string} tag
 * @returns {{record: Record} | {reason: string}}
 */
export function capabilitiesOf(json, tag) {
  if (!json || typeof json !== "object") return { reason: "No capability record" };
  const { version, capabilities } = /** @type {{version?: unknown, capabilities?: unknown}} */ (
    json
  );
  if (
    typeof version !== "string" ||
    !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version) ||
    "v" + version !== tag
  ) {
    return { reason: "Capability version does not match the release tag" };
  }
  if (!Array.isArray(capabilities) || capabilities.length === 0) {
    return { reason: "No capabilities" };
  }
  const ids = new Set();
  for (const entry of capabilities) {
    if (!hasText(entry?.id) || ids.has(entry.id))
      return { reason: "Missing or duplicated capability id" };
    if (typeof entry.state !== "string" || !Object.hasOwn(STATES, entry.state)) {
      return { reason: "Unknown state for " + entry.id };
    }
    if (!hasLanguages(entry.name) || !hasLanguages(entry.note)) {
      return { reason: "Missing translation for " + entry.id };
    }
    ids.add(entry.id);
  }
  return { record: { version, capabilities } };
}

/** @param {Record} record @param {"en" | "es"} lang */
export function renderRows(record, lang) {
  return record.capabilities
    .map(({ state, name, note }) => {
      const words = STATES[state];
      return [
        "<tr>",
        "  <td>" + escape(name[lang]) + "</td>",
        "  <td>",
        '    <span class="state ' +
          words.style +
          '"><span class="sym" aria-hidden="true">' +
          words.symbol +
          "</span> " +
          words[lang] +
          "</span>",
        "  </td>",
        "  <td>" + escape(note[lang]) + "</td>",
        "</tr>",
      ].join("\n");
    })
    .join("\n");
}

/**
 * Writes both pages from a valid record, or leaves their committed rows in place.
 * @param {string} publicDir
 * @param {string} file
 * @param {string} tag
 * @param {(text: string) => void} log
 */
export function main(publicDir, file, tag, log = console.log) {
  const pages = PAGES.map(({ file: page, lang }) => {
    const path = join(publicDir, page);
    return { path, lang, html: readFileSync(path, "utf8") };
  });
  for (const { path, html } of pages) {
    if (between(html, BEGIN, END, "") === undefined) {
      log(path + " does not carry the capability markers once");
      return 1;
    }
  }

  let json;
  try {
    json = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    log("The capability file cannot be read. Keeping the committed rows.");
    return 0;
  }
  const result = capabilitiesOf(json, tag);
  if ("reason" in result) {
    log(result.reason + ". Keeping the committed rows.");
    return 0;
  }
  for (const { path, lang, html } of pages) {
    writeFileSync(
      path,
      /** @type {string} */ (between(html, BEGIN, END, renderRows(result.record, lang))),
    );
  }
  return 0;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const args = process.argv.slice(2);
  if (args.length !== 3) {
    console.error("Usage: node scripts/ide-capabilities.mjs <public-dir> <file> <tag>");
    process.exitCode = 2;
  } else {
    process.exitCode = main(.../** @type {[string, string, string]} */ (args));
  }
}
