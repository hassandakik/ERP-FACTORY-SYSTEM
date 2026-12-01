import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parse } from "yaml";

const formatScript = "format:check:changed";
const formatter = "scripts/check-changed-file-formatting.mjs";
const read = (file: string) => fs.readFileSync(file, "utf8");
const directories = ["client/src", "server", "shared", "tests", "scripts"];
const extensions = ["css", "mjs", "ts", "tsx"];
const lastCommit = directories.flatMap((directory) =>
  extensions.map((extension) => `${directory}/changed.${extension}`)
);
const fullBranch = [...lastCommit, "shared/earlier.ts"];

type Step = { run?: string; env?: Record<string, string> };
function workflowStep(workflow: string, job: string): Step & { run: string } {
  const steps: Step[] = parse(read(`.github/workflows/${workflow}.yml`)).jobs[job].steps;
  const formatting = steps.filter(
    (step): step is Step & { run: string } => typeof step.run === "string" && step.run.includes(formatScript)
  );
  expect(formatting).toHaveLength(1);
  return formatting[0];
}

describe("formatting gate parity", () => {
  let root: string;
  let base: string;
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  const write = (file: string, content: string) => {
    const target = path.join(root, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  };

  beforeAll(() => {
    root = fs.mkdtempSync(path.join(tmpdir(), "formatting-parity-"));
    git("init", "-q", "--initial-branch=main");
    git("config", "user.name", "Formatting fixture");
    git("config", "user.email", "ci@example.invalid");
    git("config", "core.hooksPath", "/dev/null");
    const scripts = JSON.parse(read("package.json")).scripts;
    write("package.json", JSON.stringify({ scripts: { [formatScript]: scripts[formatScript] } }));
    write(formatter, read(formatter));
    write("server/deleted.ts", "export const removed = true;\n");
    git("add", ".");
    git("commit", "-qm", "base");
    base = git("rev-parse", "HEAD");
    git("update-ref", "refs/remotes/origin/main", base);
    git("switch", "-qc", "feature");
    write("shared/earlier.ts", "export const earlier = true;\n");
    git("add", ".");
    git("commit", "-qm", "earlier change");
    git("rm", "-q", "server/deleted.ts");
    for (const file of [
      ...lastCommit,
      "client/public/outside.ts",
      "docs/outside.mjs",
      "server/other.js",
      "tests/other.json",
    ]) {
      write(file, "fixture\n");
    }
    git("add", ".");
    git("commit", "-qm", "latest change");
    write(
      "node_modules/prettier/bin/prettier.cjs",
      'require("node:fs").writeFileSync("selected.json", JSON.stringify(process.argv.slice(2)));'
    );
  });
  afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

  // Run the checked-in shell, including its choice of base, with the real npm
  // formatting command. Other npm checks in the Main Certification step have
  // their own jobs/tests and are outside this disposable source fixture.
  function expectSelection(shell: string, env: Record<string, string>, expected: string[]) {
    const capture = path.join(root, "selected.json");
    fs.rmSync(capture, { force: true });
    const onlyFormatting = `npm() { if [[ "$1" == run && "$2" == "${formatScript}" ]]; then command npm "$@"; fi; }`;
    execFileSync("bash", ["-e", "-c", `${onlyFormatting}\n${shell}`], {
      cwd: root,
      env: {
        PATH: process.env.PATH,
        RUNNER_TEMP: root,
        npm_config_userconfig: "/dev/null",
        npm_config_cache: path.join(root, "npm-cache"),
        ...env,
      },
    });
    const [option, ...files] = JSON.parse(read(capture)) as string[];
    expect(option).toBe("--check");
    expect(files.sort()).toEqual([...expected].sort());
  }

  it("checks supported files across the local branch, excluding deleted and out-of-scope files", () => {
    expectSelection(`npm run ${formatScript}`, {}, fullBranch);
  });

  it("checks the same paths across the whole PR from its declared base", () => {
    const step = workflowStep("pr-checks", "lint-format");
    expect(step.env?.PR_BASE_SHA).toBe("${{ github.event.pull_request.base.sha }}");
    expectSelection(step.run, { GITHUB_EVENT_NAME: "pull_request", PR_BASE_SHA: base }, fullBranch);
    expectSelection(
      step.run,
      { GITHUB_EVENT_NAME: "pull_request", PR_BASE_SHA: git("rev-parse", "HEAD^") },
      lastCommit
    );
  });

  it("compares manual PR validation and Main Certification to the first parent", () => {
    const pr = workflowStep("pr-checks", "lint-format");
    expectSelection(pr.run, { GITHUB_EVENT_NAME: "workflow_dispatch", PR_BASE_SHA: "" }, lastCommit);
    const main = workflowStep("main-certification", "static");
    expectSelection(main.run, { GITHUB_EVENT_NAME: "push" }, lastCommit);
  });

  it("keeps CircleCI as a formatting-free compatibility bridge", () => {
    const circle = parse(read(".circleci/config.yml")) as {
      jobs: Record<string, { steps?: Array<{ run?: string | { command?: string } }> }>;
    };
    expect(circle.jobs["github-ci-gate"]).toBeDefined();
    const commands = Object.values(circle.jobs).flatMap((job) =>
      (job.steps ?? []).map((step) => (typeof step.run === "string" ? step.run : (step.run?.command ?? "")))
    );
    expect(commands.length).toBeGreaterThan(0);
    expect(commands.filter((command) => /prettier|--diff-filter=ACMR/.test(command))).toEqual([]);
  });
});
