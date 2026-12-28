import { describe, expect, it } from "vitest";
import { buildSeed } from "./seed";

describe("public demo fixture contacts", () => {
  it("uses dummy phone prefixes, non-routable emails and non-production material URLs", () => {
    const db = buildSeed(new Date("2026-12-28T12:00:00Z"));
    const phones = [...db.students.flatMap(s => [s.phone, s.guardianPhone]), ...db.teachers.map(t => t.phone), ...db.applications.map(a => a.phone)];
    expect(phones.length).toBeGreaterThan(0);
    expect(phones.every(p => p?.startsWith("+998 00 "))).toBe(true);
    expect([...db.users.map(u => u.email), ...db.teachers.map(t => t.email)].every(e => e?.endsWith("@example.invalid"))).toBe(true);
    expect(db.materials.every(m => m.url?.startsWith("https://example.invalid/"))).toBe(true);
  });
});
