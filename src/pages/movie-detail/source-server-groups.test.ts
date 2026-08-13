import { describe, expect, it } from "vitest";
import type { PlayerServer } from "../../domain/media/playback-sources";
import {
  choosePreferredSourceServerName,
  groupSourceServers,
} from "./source-server-groups";

const servers: PlayerServer[] = [
  { name: "Tự động · Ưu tiên nguồn tốt nhất", items: [] },
  { name: "PhimAPI · Thuyết Minh", items: [] },
  { name: "PhimAPI · Vietsub", items: [] },
  { name: "Nguồn phụ · Vietsub #1", items: [] },
];

describe("groupSourceServers", () => {
  it("hides automatic sources and groups language variants by provider", () => {
    expect(groupSourceServers(servers)).toEqual([
      {
        provider: "PhimAPI",
        options: [
          { label: "Thuyết Minh", server: servers[1] },
          { label: "Vietsub", server: servers[2] },
        ],
      },
      {
        provider: "Nguồn phụ",
        options: [{ label: "Vietsub #1", server: servers[3] }],
      },
    ]);
  });
});

describe("choosePreferredSourceServerName", () => {
  it("keeps a selected manual server", () => {
    expect(choosePreferredSourceServerName(servers, "PhimAPI · Thuyết Minh")).toBe("PhimAPI · Thuyết Minh");
  });

  it("prefers Vietsub when the current server is automatic", () => {
    expect(choosePreferredSourceServerName(servers, servers[0].name)).toBe("PhimAPI · Vietsub");
  });
});
