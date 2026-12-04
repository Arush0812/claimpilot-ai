import { readFile, readdir } from "node:fs/promises";
import assert from "node:assert/strict";
import path from "node:path";
async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  return (
    await Promise.all(
      entries.map((x) =>
        x.isDirectory() ? walk(path.join(dir, x.name)) : path.join(dir, x.name),
      ),
    )
  ).flat();
}
const files = await walk("src");
for (const file of files) {
  const content = await readFile(file, "utf8");
  for (const expression of [
    /dangerouslySetInnerHTML/,
    /generativelanguage\.googleapis\.com/,
    /AIza[\w-]{35}/,
    /-----BEGIN (?:RSA )?PRIVATE KEY-----/,
    /getStorage\(/,
  ])
    assert(
      !expression.test(content),
      "Unexpected remote, injection or credential pattern in " + file,
    );
}
const config = JSON.parse(await readFile("firebase.json", "utf8"));
assert.equal(config.hosting.public, "dist");
assert.match(
  await readFile("firestore.rules", "utf8"),
  /allow read, write: if false/,
);
assert.match(
  await readFile("src/ai/firebase.ts", "utf8"),
  /import\.meta\.env\.DEV/,
);
assert.match(
  await readFile("src/ai/firebase.ts", "utf8"),
  /ReCaptchaEnterpriseProvider/,
);
const lock = JSON.parse(await readFile("package-lock.json", "utf8"));
const licenses = new Set(
  Object.values(lock.packages)
    .map((p) => p.license)
    .filter(Boolean),
);
assert.match(await readFile("LICENSE", "utf8"), /Apache License/);
console.log(
  "Passed source credential, unsafe rendering, remote API, hosting, App Check guard and rules checks across " +
    files.length +
    " source files.",
);
console.log("Lockfile licenses: " + [...licenses].sort().join(", "));
