import { describe, expect, it } from "vitest";

import { isNoScrapeHost, isNoScrapeUrl } from "@/lib/scrape-policy";

describe("scrape-policy (DEC-035)", () => {
  it("bloqueia redes sociais e seus CDNs, inclusive subdomínios", () => {
    expect(isNoScrapeUrl("https://www.instagram.com/p/abc/")).toBe(true);
    expect(isNoScrapeHost("scontent-gru1-1.cdninstagram.com")).toBe(true);
    expect(isNoScrapeHost("m.facebook.com")).toBe(true);
    expect(isNoScrapeHost("www.linkedin.com")).toBe(true);
  });

  it("não confunde domínios parecidos nem portais de notícia", () => {
    expect(isNoScrapeHost("notinstagram.com")).toBe(false);
    expect(isNoScrapeHost("tecnoblog.net")).toBe(false);
    expect(isNoScrapeUrl("não é url")).toBe(false);
  });
});
