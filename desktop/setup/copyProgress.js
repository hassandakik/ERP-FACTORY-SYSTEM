const fs = require("node:fs");
const path = require("node:path");

// Use the largest files as a lightweight estimate while NSIS extracts the package.
// Ignore pre-existing files until the installer replaces them during an upgrade.
function samples(root) {
  return fs
    .readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((file) => file.isFile())
    .map((file) => path.join(file.parentPath, file.name))
    .map((file) => ({ name: path.relative(root, file), size: fs.statSync(file).size }))
    .filter((file) => file.size > 1024 * 1024)
    .sort((a, b) => b.size - a.size)
    .slice(0, 100);
}
function monitor(root, files, report) {
  const total = files.reduce((bytes, file) => bytes + file.size, 0);
  const pending = new Map(
    files.map(({ name, size }) => {
      const file = path.join(root, name);
      return [file, { size, previous: fs.statSync(file, { throwIfNoEntry: false })?.ctimeMs }];
    })
  );
  let copied = 0;
  return setInterval(() => {
    for (const [file, { size, previous }] of pending) {
      const stat = fs.statSync(file, { throwIfNoEntry: false });
      if (stat?.size !== size || stat.ctimeMs === previous) continue;
      pending.delete(file);
      copied += size;
    }
    if (copied) report(35 + Math.floor((54 * copied) / total), "Copying application files");
  }, 450);
}
module.exports = { samples, monitor };
