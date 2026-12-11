import "server-only";
import path from "node:path";
import { Font } from "@react-pdf/renderer";

let done = false;
export function registerFonts() {
  if (done) return;
  const dir = path.join(process.cwd(), "assets", "fonts");
  Font.register({ family: "Inter", fonts: [
    { src: path.join(dir, "Inter_400Regular.ttf"), fontWeight: 400 },
    { src: path.join(dir, "Inter_500Medium.ttf"), fontWeight: 500 },
    { src: path.join(dir, "Inter_600SemiBold.ttf"), fontWeight: 600 },
    { src: path.join(dir, "Inter_700Bold.ttf"), fontWeight: 700 },
  ] });
  Font.register({ family: "NotoSans", fonts: [
    { src: path.join(dir, "NotoSans_400Regular.ttf"), fontWeight: 400 },
    { src: path.join(dir, "NotoSans_700Bold.ttf"), fontWeight: 700 },
    { src: path.join(dir, "NotoSans_700Bold.ttf"), fontWeight: 600 },
    { src: path.join(dir, "NotoSans_400Regular.ttf"), fontWeight: 500 },
  ] });
  Font.registerHyphenationCallback((w) => [w]);
  done = true;
}
