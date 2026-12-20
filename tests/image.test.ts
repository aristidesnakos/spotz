import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { config } from "../src/lib/config";
import { prepareImage } from "../src/lib/pipeline/extract";

describe("prepareImage", () => {
  it("shrinks an iPhone-size screenshot to the model's working size as JPEG", async () => {
    const png = await sharp({ create: { width: 1179, height: 2556, channels: 3, background: "#fff" } }).png().toBuffer();
    const out = await prepareImage(png);
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe("jpeg");
    expect(Math.max(meta.width!, meta.height!)).toBe(config.maxImageEdge);
  });
});
