import localFont from "next/font/local";

/*
  Self-hosted with next/font so the two fonts every page needs are preloaded with the HTML (instead of being found
  only after the CSS downloads), and the main families get a size-matched fallback, so text does not jump when the
  real font arrives on a slow phone connection. Files are the same OFL-licensed ones @fontsource-variable shipped.

  Latin glyphs come from the preloaded latin files. The latin-ext files (which hold ₹) and Devanagari load only on
  pages that use those characters, thanks to unicode-range. They are listed first in the font stack (globals.css) and
  have no fallback of their own, so for ordinary letters the browser moves straight on to the latin family.
*/
// next/font needs literal option values, so the unicode ranges (copied from @fontsource) are written inline.
const instrumentSans = localFont({ src: "./instrument-sans-latin-wght-normal.woff2", weight: "400 700", display: "swap", variable: "--f-sans" });
const instrumentSansExt = localFont({
  src: "./instrument-sans-latin-ext-wght-normal.woff2", weight: "400 700", display: "swap", variable: "--f-sans-ext",
  preload: false, adjustFontFallback: false, declarations: [{ prop: "unicode-range", value: "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF" }],
});
const bricolage = localFont({ src: "./bricolage-grotesque-latin-wght-normal.woff2", weight: "200 800", display: "swap", variable: "--f-display" });
const bricolageExt = localFont({
  src: "./bricolage-grotesque-latin-ext-wght-normal.woff2", weight: "200 800", display: "swap", variable: "--f-display-ext",
  preload: false, adjustFontFallback: false, declarations: [{ prop: "unicode-range", value: "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF" }],
});
const notoDevanagari = localFont({
  src: "./noto-sans-devanagari-devanagari-wght-normal.woff2", weight: "100 900", display: "swap", variable: "--f-deva",
  preload: false, adjustFontFallback: false, declarations: [{ prop: "unicode-range", value: "U+0900-097F,U+1CD0-1CF4,U+1CF7-1CF9,U+200C-200D,U+20A8,U+20F0,U+25CC,U+A830-A839,U+A8E0-A8FF,U+11B00-11B0A" }],
});

/** Put on <html> in each root layout: defines the font variables used by --font-sans / --font-display. */
export const fontVariables = [instrumentSans, instrumentSansExt, bricolage, bricolageExt, notoDevanagari].map((f) => f.variable).join(" ");
