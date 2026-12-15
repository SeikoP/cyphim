import { describe, expect, it } from "vitest";
import { resolveServerSelection } from "./playback-sources";
import { getServerAudioKind, isAudioCompatible } from "./server-audio";
import { choosePreferredSourceServerName } from "../../pages/movie-detail/source-server-groups";

const ep = (name: string) => ({ name, slug: name, link_m3u8: "https://x/a.m3u8", link_embed: "" });
const servers = [
  { name: "#Hà Nội (Vietsub)", items: [ep("1")] },
  { name: "#Sài Gòn (Lồng Tiếng)", items: [ep("1")] },
  { name: "#Hà Nội (Lồng Tiếng)", items: [ep("1")] },
];

describe("server audio kind", () => {
  it("classifies dub vs sub", () => {
    expect(getServerAudioKind("Lồng Tiếng #1")).toBe("dub");
    expect(getServerAudioKind("Thuyết Minh")).toBe("dub");
    expect(getServerAudioKind("Vietsub")).toBe("sub");
    expect(getServerAudioKind("Server 1")).toBe("unknown");
    expect(isAudioCompatible("Lồng Tiếng", "Vietsub")).toBe(false);
  });

  it("keeps dub when the preferred dub server name drifts", () => {
    const result = resolveServerSelection(servers as never, { preferredServerName: "#Ha Noi (long tieng)", episodeName: "1" });
    expect(result.selectedServer?.name).toBe("#Hà Nội (Lồng Tiếng)");
    const fallback = resolveServerSelection(servers as never, { preferredServerName: "#Huế (Lồng Tiếng)", episodeName: "1" });
    expect(fallback.selectedServer?.name).toContain("Lồng Tiếng");
  });

  it("does not fall back to Vietsub when a dub server is current but renamed", () => {
    expect(choosePreferredSourceServerName(servers as never, "#Huế (Lồng Tiếng)")).toContain("Lồng Tiếng");
    expect(choosePreferredSourceServerName(servers as never, "")).toContain("Vietsub");
  });
});
