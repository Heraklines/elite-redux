import { LocaleBackend } from "#app/i18n-locale-backend";
import { localeFileName } from "#app/i18n-namespace-map";
import HttpBackend from "i18next-http-backend";
import { afterEach, describe, expect, it, vi } from "vitest";

function read(backend: LocaleBackend, language: string, ns: string) {
  return new Promise((resolve, reject) => {
    backend.read(language, ns, (error, data) => (error ? reject(error) : resolve(data)));
  });
}

describe("boot translations", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("shares each language download and leaves absent translations to i18next", async () => {
    const backend = new LocaleBackend({ en: "en.json", de: "de.json" });
    const get = vi.fn(async (url: string) => Response.json({ menu: { name: url }, titles: { id: 1 } }));
    vi.stubGlobal("fetch", get);
    expect(
      await Promise.all([
        read(backend, "en", "titles"),
        read(backend, "en", "menu"),
        read(backend, "de", "menu"),
        read(backend, "de", "absent"),
      ]),
    ).toEqual([{ id: 1 }, { name: "en.json" }, { name: "de.json" }, {}]);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("uses individual files on a bad pack or an unpacked dev build", async () => {
    const backend = new LocaleBackend({ en: "en.json" });
    const get = vi.fn(async () => new Response("<html>wrong route</html>"));
    vi.stubGlobal("fetch", get);
    const fallback = vi
      .spyOn(HttpBackend.prototype, "read")
      .mockImplementation((language, ns, done) => done(null, { language, ns }));
    for (const ns of ["titles", "menu"]) {
      expect(await read(backend, "en", ns)).toEqual({ language: "en", ns });
    }
    expect(await read(backend, "de", "menu")).toEqual({ language: "de", ns: "menu" });
    expect(get).toHaveBeenCalledTimes(1);
    expect(fallback).toHaveBeenCalledTimes(3);
  });

  it("keeps custom and nested file names", () => {
    expect(localeFileName("titles")).toBe("trainer-titles");
    expect(localeFileName("mysteryEncounters/aTrainersTest")).toBe("mystery-encounters/a-trainers-test-dialogue");
  });
});
