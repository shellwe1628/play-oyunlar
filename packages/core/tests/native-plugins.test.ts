import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = (p: string): string => fileURLToPath(new URL(`../../../${p}`, import.meta.url));

/**
 * Capacitor iOS calls a plugin method through the Objective-C selector "<name>:". A selector in
 * one of the ARC method families (init, new, copy, mutableCopy, alloc) changes the memory rules:
 * an init-family callee consumes self, so calling it on a live plugin over-releases it. App Store
 * 1.0.0 shipped a GameCenter method named "init": the plugin was freed on the first call and the
 * Game Center sign-in never answered.
 */
const FAMILY = /^(init|new|copy|mutableCopy|alloc)($|[A-Z_])/;

describe('native plugin method names', () => {
  it('GameCenterPlugin.swift exports no ARC-family selector', () => {
    const src = readFileSync(root('tools/ipa/GameCenterPlugin.swift'), 'utf8');
    const names = [...src.matchAll(/CAPPluginMethod\(name: "([^"]+)"/g)].map((m) => m[1] ?? '');
    expect(names).toContain('setup');
    expect(names.filter((n) => FAMILY.test(n))).toEqual([]);
  });

  it('PlayGamesPlugin.java answers the same calls', () => {
    const java = readFileSync(root('tools/aab/PlayGamesPlugin.java'), 'utf8');
    const swift = readFileSync(root('tools/ipa/GameCenterPlugin.swift'), 'utf8');
    const javaNames = [...java.matchAll(/@PluginMethod\s+public void (\w+)\(/g)].map((m) => m[1] ?? '').sort();
    const swiftNames = [...swift.matchAll(/CAPPluginMethod\(name: "([^"]+)"/g)].map((m) => m[1] ?? '').sort();
    expect(javaNames).toEqual(swiftNames);
  });
});
