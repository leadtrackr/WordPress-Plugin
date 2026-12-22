// Renders the WordPress.org plugin page banner into .wordpress-org/:
// banner-1544x500.png (retina) and banner-772x250.png. They go into the
// top-level assets/ folder of the plugin's SVN repository, next to the icons,
// not into the plugin itself.
//
// Uses the renderer, the Geist font and the logo of the LeadTrackr app, so the
// banner matches the app's share image:
//
//   node dev/brand/render-banner.mjs
//   LEADTRACKR_APP=/path/to/leadtrackr node dev/brand/render-banner.mjs

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const app = process.env.LEADTRACKR_APP || join(homedir(), "Projects/leadtrackr");
const repo = join(dirname(fileURLToPath(import.meta.url)), "../..");
const out = join(repo, ".wordpress-org");

const require = createRequire(join(app, "package.json"));
const { ImageResponse } = require("next/dist/compiled/@vercel/og/index.node.js");
const { createElement: h } = require("react");

const GREEN = "#52B483";
const NAVY = "#020A24";

const logoSvg = readFileSync(join(app, "public/logo.svg"), "utf8");
const logoUri = `data:image/svg+xml;base64,${Buffer.from(logoSvg).toString("base64")}`;

const font = (file) => readFileSync(join(app, "node_modules/geist/dist/fonts/geist-sans", file));
const fonts = [
  { name: "Geist", data: font("Geist-Regular.ttf"), weight: 400, style: "normal" },
  { name: "Geist", data: font("Geist-SemiBold.ttf"), weight: 600, style: "normal" },
  { name: "Geist", data: font("Geist-Bold.ttf"), weight: 800, style: "normal" },
];

// Names only, no logos: the form plugins' marks are theirs.
const FORM_PLUGINS = [
  "Gravity Forms",
  "Contact Form 7",
  "Elementor",
  "WPForms",
  "Fluent Forms",
  "Ninja Forms",
  "Formidable",
  "Forminator",
  "SureForms",
  "Divi",
];

// Every size is written for the 1544 x 500 banner and multiplied by s.
const banner = (s) =>
  h(
    "div",
    {
      style: {
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: `${56 * s}px ${88 * s}px`,
        fontFamily: "Geist",
        backgroundColor: "#FFFFFF",
        backgroundImage: "radial-gradient(ellipse 60% 90% at 22% 0%, #E3F3EA 0%, #FFFFFF 100%)",
      },
    },
    h(
      "div",
      { style: { display: "flex", flexDirection: "column", width: 760 * s } },
      h("img", { src: logoUri, width: 278 * s, height: 44 * s }),
      h(
        "div",
        {
          style: {
            display: "flex",
            alignItems: "center",
            alignSelf: "flex-start",
            gap: 10 * s,
            marginTop: 34 * s,
            padding: `${8 * s}px ${18 * s}px`,
            borderRadius: 999,
            background: "#FFFFFF",
            border: "1px solid #E5E7EB",
            fontSize: 20 * s,
            color: NAVY,
          },
        },
        h("div", { style: { width: 10 * s, height: 10 * s, borderRadius: 999, background: GREEN } }),
        "Offline conversion tracking for WordPress",
      ),
      h(
        "div",
        {
          style: {
            display: "flex",
            flexDirection: "column",
            marginTop: 22 * s,
            fontSize: 66 * s,
            fontWeight: 800,
            lineHeight: 1.08,
            letterSpacing: -1.5 * s,
            color: "#000000",
          },
        },
        h("div", { style: { display: "flex" } }, "Optimize your ads"),
        h(
          "div",
          { style: { display: "flex" } },
          "for",
          h("span", { style: { color: GREEN, marginLeft: 18 * s } }, "closed deals"),
        ),
      ),
      h(
        "div",
        { style: { display: "flex", marginTop: 20 * s, fontSize: 23 * s, lineHeight: 1.4, color: "#4B5563" } },
        "Every form on your site becomes a lead, with the ad that brought it in.",
      ),
    ),
    h(
      "div",
      { style: { display: "flex", flexDirection: "column", width: 520 * s } },
      h(
        "div",
        {
          style: {
            display: "flex",
            fontSize: 17 * s,
            fontWeight: 600,
            letterSpacing: 2.5 * s,
            color: "#6B7280",
            marginBottom: 16 * s,
          },
        },
        "WORKS WITH",
      ),
      h(
        "div",
        { style: { display: "flex", flexWrap: "wrap", gap: 12 * s } },
        ...FORM_PLUGINS.map((name) =>
          h(
            "div",
            {
              key: name,
              style: {
                display: "flex",
                padding: `${9 * s}px ${18 * s}px`,
                borderRadius: 999,
                background: "#FFFFFF",
                border: "1px solid #E5E7EB",
                boxShadow: "0 1px 2px rgba(2, 10, 36, 0.06)",
                fontSize: 21 * s,
                fontWeight: 600,
                color: NAVY,
              },
            },
            name,
          ),
        ),
      ),
    ),
  );

mkdirSync(out, { recursive: true });
for (const [width, height] of [
  [1544, 500],
  [772, 250],
]) {
  const response = new ImageResponse(banner(width / 1544), { width, height, fonts });
  const file = join(out, `banner-${width}x${height}.png`);
  writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  console.log(`wrote ${file}`);
}
