// Generates the app icon (light, dark, tinted) and marketing art from SVG.
//   node ios/design/make-icons.mjs
import sharp from "sharp";
import { writeFileSync, mkdirSync } from "node:fs";

const S = 1024;
// Pin centred, viewfinder corners around it.
const pinPath = (fill, hole) => `
  <path d="M512 214c-120 0-212 92-212 208 0 152 176 330 200 354a17 17 0 0 0 24 0c24-24 200-202 200-354 0-116-92-208-212-208z" fill="${fill}"/>
  <path d="M512 330l27 55 61 9-44 43 10 61-54-29-54 29 10-61-44-43 61-9z" fill="${hole}"/>`;
const corners = (stroke) => `
  <g fill="none" stroke="${stroke}" stroke-width="44" stroke-linecap="round" stroke-linejoin="round">
    <path d="M196 330V250a54 54 0 0 1 54-54h80"/>
    <path d="M694 196h80a54 54 0 0 1 54 54v80"/>
    <path d="M828 694v80a54 54 0 0 1-54 54h-80"/>
    <path d="M330 828h-80a54 54 0 0 1-54-54v-80"/>
  </g>`;

const light = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#FF6B3D"/><stop offset="1" stop-color="#D9262E"/></linearGradient></defs>
  <rect width="${S}" height="${S}" fill="url(#g)"/>
  ${corners("rgba(255,255,255,0.92)")}
  ${pinPath("#FFFFFF", "#E8402F")}
</svg>`;

const dark = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">
  <defs><linearGradient id="p" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#FF7A4A"/><stop offset="1" stop-color="#E5332C"/></linearGradient></defs>
  ${corners("#FF8A5C")}
  ${pinPath("url(#p)", "#1A1A1A")}
</svg>`;

// Tinted: grayscale on transparent; iOS applies the user's tint.
const tinted = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">
  ${corners("#BFBFBF")}
  ${pinPath("#FFFFFF", "#000000")}
</svg>`;

const out = "ios/Spotz/Assets.xcassets/AppIcon.appiconset";
mkdirSync(out, { recursive: true });
// App Store icons must not have an alpha channel (light). Dark/tinted may.
await sharp(Buffer.from(light)).flatten({ background: "#E8402F" }).removeAlpha().png().toFile(`${out}/AppIcon.png`);
await sharp(Buffer.from(dark)).png().toFile(`${out}/AppIcon-Dark.png`);
await sharp(Buffer.from(tinted)).png().toFile(`${out}/AppIcon-Tinted.png`);
writeFileSync(`${out}/Contents.json`, JSON.stringify({
  images: [
    { filename: "AppIcon.png", idiom: "universal", platform: "ios", size: "1024x1024" },
    { appearances: [{ appearance: "luminosity", value: "dark" }], filename: "AppIcon-Dark.png", idiom: "universal", platform: "ios", size: "1024x1024" },
    { appearances: [{ appearance: "luminosity", value: "tinted" }], filename: "AppIcon-Tinted.png", idiom: "universal", platform: "ios", size: "1024x1024" },
  ],
  info: { author: "xcode", version: 1 },
}, null, 2));

// Preview sheet for review (not shipped): light, dark on black, tinted on grey, plus small sizes.
const r = 180;
const mask = Buffer.from(`<svg width="${S}" height="${S}"><rect width="${S}" height="${S}" rx="${r}" fill="#fff"/></svg>`);
const rounded = async (svg, bg) => sharp(await sharp(Buffer.from(svg)).flatten(bg ? { background: bg } : undefined).png().toBuffer())
  .composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
const tiles = [await rounded(light), await rounded(dark, "#000"), await rounded(tinted, "#3A3A3C")];
const small = await sharp(tiles[0]).resize(120).toBuffer();
const tiny = await sharp(tiles[0]).resize(60).toBuffer();
await sharp({ create: { width: 3 * 1100 + 100, height: 1300, channels: 3, background: "#F2F2F7" } })
  .composite([
    ...tiles.map((t, i) => ({ input: t, left: 100 + i * 1100, top: 60 })),
    { input: small, left: 100, top: 1140 }, { input: tiny, left: 260, top: 1170 },
  ])
  .png().toFile("ios/design/icon-preview.png");
console.log("icons written");
