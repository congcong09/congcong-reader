import { describe, expect, test } from "vitest";
import {
  nextThemePreference,
  readThemePreference,
  resolveTheme,
  themePreferenceLabel,
  writeThemePreference,
} from "./theme";

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}

describe("theme preference", () => {
  test("defaults to system when nothing or an invalid value is stored", () => {
    expect(readThemePreference(memoryStorage())).toBe("system");
    expect(
      readThemePreference(memoryStorage({ "congcong-reader.theme": "sepia" })),
    ).toBe("system");
  });

  test("reads and writes valid preferences", () => {
    const storage = memoryStorage({ "congcong-reader.theme": "dark" });
    expect(readThemePreference(storage)).toBe("dark");

    writeThemePreference("light", storage);
    expect(readThemePreference(storage)).toBe("light");
  });

  test("survives storage failures", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readThemePreference(broken)).toBe("system");
    expect(() => writeThemePreference("dark", broken)).not.toThrow();
  });

  test("cycles system -> light -> dark -> system", () => {
    expect(nextThemePreference("system")).toBe("light");
    expect(nextThemePreference("light")).toBe("dark");
    expect(nextThemePreference("dark")).toBe("system");
  });

  test("resolves light and dark from preference and system state", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });

  test("labels preferences for the UI", () => {
    expect(themePreferenceLabel("system")).toBe("跟随系统");
    expect(themePreferenceLabel("light")).toBe("浅色");
    expect(themePreferenceLabel("dark")).toBe("深色");
  });
});
