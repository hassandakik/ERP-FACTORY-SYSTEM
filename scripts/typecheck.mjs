import { spawnSync } from "node:child_process";

// Release the native compiler heap between projects. Both include shared
// sources and ambient declarations and inherit the root strictness settings.
for (const side of ["client", "server"]) {
  console.log(`Checking ${side} and shared sources`);
  const result = spawnSync(
    process.execPath,
    [
      "node_modules/@typescript/native/bin/tsc",
      "--noEmit",
      "--incremental",
      "false",
      "--singleThreaded",
      "--checkers",
      "1",
      "-p",
      `tsconfig.check-${side}.json`,
      ...process.argv.slice(2),
    ],
    {
      stdio: "inherit",
      env: { GOMEMLIMIT: "3300MiB", GOMAXPROCS: "2", ...process.env },
    },
  );
  if (result.error) throw result.error;
  if (result.signal) console.error(`Compiler stopped by ${result.signal}`);
  if (result.status !== 0) process.exitCode = result.status ?? 1;
}
