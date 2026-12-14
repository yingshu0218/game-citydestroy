import { build } from "esbuild";
import fs from "node:fs";
const assets = {};
for (const file of fs.readdirSync("art"))
  assets[file.split(".")[0]] =
    "data:image/webp;base64," +
    fs.readFileSync("art/" + file).toString("base64");
for (const file of fs.readdirSync("audio")) {
  if (file.endsWith(".mp3"))
    assets["snd_" + file.slice(0, -4)] =
      "data:audio/mpeg;base64," +
      fs.readFileSync("audio/" + file).toString("base64");
}
const js = (
  await build({
    entryPoints: ["src/game.js"],
    bundle: true,
    format: "iife",
    minify: true,
    write: false,
    legalComments: "inline",
    target: "es2020",
  })
).outputFiles[0].text;
const page = fs
  .readFileSync("src/index.html", "utf8")
  .replace("/*STYLE*/", () => fs.readFileSync("src/style.css", "utf8"))
  .replace("/*ASSETS*/", () => JSON.stringify(assets))
  .replace("/*CODE*/", () => js.replace(/<\/script/gi, "<\\/script"));
fs.mkdirSync("out", { recursive: true });
fs.writeFileSync(
  "out/index.html",
  page.replace(
    "<head>",
    () =>
      "<head><!--\n" +
      fs.readFileSync("LICENSES.txt", "utf8").replaceAll("--", "- -") +
      "\n-->",
  ),
);
console.log("Packaged " + (page.length / 1048576).toFixed(2) + " MiB");
