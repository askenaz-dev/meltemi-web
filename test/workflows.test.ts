// The repository's pipelines, read as text: what starts each one, where it runs, the order of its
// steps, and which secrets it may name. The code's workflows hold one deploy token and one npm
// token at most. The infrastructure bootstrap is in the private Workspace repository.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DIR = join(ROOT, ".github", "workflows");
const read = (name: string) => readFileSync(join(DIR, name), "utf8");

/** The names of the secrets a workflow reads: every `secrets.NAME` inside a `${{ }}` expression. */
const secretsOf = (text: string) =>
  [
    ...new Set(
      [...text.matchAll(/\$\{\{([^}]*)\}\}/g)].flatMap((expression) =>
        [...expression[1]!.matchAll(/\bsecrets\.([A-Z0-9_]+)/g)].map((m) => m[1]!),
      ),
    ),
  ].sort();

/** The position of `needle` in `text`, failing the test when it is absent. */
function at(text: string, needle: string): number {
  const index = text.indexOf(needle);
  expect(index, needle).toBeGreaterThanOrEqual(0);
  return index;
}

const WORKER_SECRETS = [
  "SESSION_PRIVATE_KEY",
  "STATE_SECRET",
  "GITHUB_CLIENT_SECRET",
  "GOOGLE_CLIENT_SECRET",
  "EVENTS_SECRET_DIAGRAMS",
];

describe("the workflows", () => {
  it("are the seven the delivery describes", () => {
    expect(readdirSync(DIR).sort()).toEqual([
      "ci.yml",
      "deploy.yml",
      "infrastructure-lease.yml",
      "release.yml",
    ]);
  });

  it("read every secret as ${{ secrets.NAME }} and nowhere print one", () => {
    for (const name of readdirSync(DIR)) {
      const text = read(name);
      expect(text, name).not.toMatch(/echo[^\n]*\$\{\{\s*secrets\./);
      expect(text, name).not.toMatch(/\bwrangler secret\b/);
    }
  });

  it("start from read-only permissions", () => {
    for (const name of readdirSync(DIR)) {
      if (name === "infrastructure-lease.yml") {
        expect(read(name)).toMatch(/^permissions: \{\}$/m);
      } else {
        expect(read(name), name).toMatch(/^permissions:\n {2}contents: read/m);
      }
    }
  });
});

describe("ci.yml", () => {
  const text = read("ci.yml");

  it("runs on pushes to main and pull requests, retaining queued main runs", () => {
    expect(text).toMatch(/push:\n\s+branches: \[main\]\n\s+pull_request:/);
    expect(text).toMatch(/cancel-in-progress: false\n\s+queue: max/);
  });

  it("checks the workspace on Node 22 and 24, on Linux and Windows", () => {
    expect(text).toMatch(/os: \[ubuntu-latest, windows-latest\]/);
    expect(text).toMatch(/node: \[22, 24\]/);
    for (const step of [
      "pnpm install --frozen-lockfile",
      "pnpm typecheck",
      "pnpm lint",
      "pnpm build",
      "pnpm test",
    ]) {
      at(text, `run: ${step}`);
    }
  });

  it("drives the portal in the runner's Chrome too, after the clean install", () => {
    const job = text.slice(at(text, "\n  browser:"));
    expect(at(job, "run: pnpm install --frozen-lockfile")).toBeLessThan(
      at(job, "run: pnpm docs:browser"),
    );
  });

  it("drives the site in the runner's Chrome, after a clean install", () => {
    const job = text.slice(at(text, "\n  browser:"));
    expect(job).toMatch(/runs-on: ubuntu-latest/);
    expect(job).not.toMatch(/matrix:/);
    expect(at(job, "run: pnpm install --frozen-lockfile")).toBeLessThan(
      at(job, "run: pnpm site:browser"),
    );
  });

  it("names no secret and no environment", () => {
    expect(secretsOf(text)).toEqual([]);
    expect(text).not.toMatch(/environment:/);
  });
});

describe("deploy.yml", () => {
  const text = read("deploy.yml");

  it("deploys only current CI-approved main, retaining queued runs", () => {
    expect(text).toContain("needs: source");
    expect(text).toContain("if: needs.source.outputs.current == 'true'");
    expect(text).toContain("node ../.automation/scripts/ci-source.mjs current");
  });

  it("deploys from the production environment with the deploy token only", () => {
    expect(text).toMatch(/environment: production/);
    expect(secretsOf(text)).toEqual(["CLOUDFLARE_API_TOKEN"]);
    for (const name of WORKER_SECRETS) expect(text, name).not.toContain(name);
  });

  it("writes the IDE's latest release into its pages after identity and before the site", () => {
    const identity = at(text, "wrangler deploy -c wrangler.deploy.json");
    const release = at(text, "run: node scripts/ide-release.mjs public");
    const upload = text.indexOf("pnpm exec wrangler deploy", identity + 1);
    expect(identity).toBeLessThan(release);
    expect(release).toBeLessThan(upload);
    expect(text).toContain("GH_TOKEN: ${{ github.token }}");
    expect(text).toMatch(/workflow_dispatch:/);
  });

  it("verifies the IDE capability file before rendering or deploying the site", () => {
    const start = at(text, "- name: The IDE's verified capability record");
    const end = at(text, "- name: Family site");
    expect(start).toBeLessThan(end);
    const step = text.slice(start, end);
    expect(step).toContain("--pattern capabilities.json");
    expect(step).toMatch(
      /if .*[\s\S]+gh attestation verify[\s\S]+--signer-workflow askenaz-dev\/meltemi\/\.github\/workflows\/release\.yml; then\s+node scripts\/ide-capabilities\.mjs public/,
    );
    expect(secretsOf(step)).toEqual([]);
  });

  it("deploys the documentation portal after the site, in production, from the same approved source", () => {
    const job = text.slice(at(text, "\n  docs:"));
    expect(job).toContain("needs: [source, deploy]");
    expect(job).toContain("if: needs.source.outputs.current == 'true'");
    expect(job).toMatch(/environment: production/);
    expect(job).toContain("ref: ${{ needs.source.outputs.sha }}");
    expect(secretsOf(job)).toEqual(["CLOUDFLARE_API_TOKEN"]);
    expect(job).toContain("CLOUDFLARE_ACCOUNT_ID: ${{ vars.CLOUDFLARE_ACCOUNT_ID }}");
    expect(job).toContain("GH_TOKEN: ${{ github.token }}");
    // Superseded source is refused, then the release build, which fails on an unreadable product
    // before the upload; the site's job is another job, already done.
    const current = at(job, "node ../.automation/scripts/ci-source.mjs current");
    const build = at(job, "run: pnpm --filter @meltemi/docs build --from release");
    const upload = at(job, "run: pnpm exec wrangler deploy");
    expect(current).toBeLessThan(build);
    expect(build).toBeLessThan(upload);
    expect(job).toContain("working-directory: source/packages/docs");
    expect(job.match(/if: steps\.current\.outputs\.current == 'true'/g)).toHaveLength(3);
    expect(at(text, "\n  deploy:")).toBeLessThan(at(text, "\n  docs:"));
  });

  it("uploads the portal only once Terraform has declared its Worker", () => {
    const job = text.slice(at(text, "\n  docs:"));
    const declared = at(job, "/workers/workers/meltemi-docs");
    const build = at(job, "run: pnpm --filter @meltemi/docs build --from release");
    expect(declared).toBeLessThan(build);
    expect(job).toContain('404)\n              echo "::notice::meltemi-docs is not declared yet');
    expect(job).toContain("exit 1");
    expect(
      job.match(
        /if: steps\.current\.outputs\.current == 'true' && steps\.declared\.outputs\.declared == 'true'/g,
      ),
    ).toHaveLength(2);
  });

  it("keeps the portal's pictures and embeddings between deploys, never a secret", () => {
    const job = text.slice(at(text, "\n  docs:"));
    expect(job).toContain("uses: actions/cache@v4");
    expect(job).toContain("path: source/packages/docs/.cache");
  });

  it("writes Terraform's ids, migrates, then uploads identity and then the site", () => {
    const config = at(text, "node scripts/deploy-config.mjs packages/identity/wrangler.jsonc");
    const migrate = at(text, "wrangler d1 migrations apply DB --remote -c wrangler.deploy.json");
    const identity = at(text, "wrangler deploy -c wrangler.deploy.json");
    const site = at(text, "working-directory: source/packages/site");
    expect(config).toBeLessThan(migrate);
    expect(migrate).toBeLessThan(identity);
    expect(identity).toBeLessThan(site);
  });
});

describe("approved delivery workflows", () => {
  it("holds one retained production queue across Wrangler deploy and Terraform plan/apply", () => {
    for (const name of ["deploy.yml", "infrastructure-lease.yml"]) {
      expect(read(name), name).toMatch(
        /^concurrency:\n(?: {2}#[^\n]*\n)* {2}group: production-reconciliation\n {2}cancel-in-progress: false\n {2}queue: max$/m,
      );
    }
    expect(read("release.yml")).not.toContain("group: production-reconciliation");
  });

  for (const name of ["release.yml", "deploy.yml"]) {
    it(`${name} validates CI before checking out exact source`, () => {
      const text = read(name);
      expect(text).toContain("workflow_run:");
      expect(text).toContain("workflows: [CI]");
      expect(text).toContain("types: [completed]");
      expect(text).toContain("github.event.workflow_run.conclusion == 'success'");
      expect(text).toContain("github.event.workflow_run.event == 'push'");
      expect(text).toContain("github.event.workflow_run.head_branch == 'main'");
      expect(text).toContain(
        "github.event.workflow_run.head_repository.full_name == github.repository",
      );
      expect(text).toContain("github.ref == 'refs/heads/main'");
      expect(text).toContain("ref: ${{ github.workflow_sha }}");
      expect(at(text, "ci-source.mjs resolve")).toBeLessThan(
        at(text, "ref: ${{ needs.source.outputs.sha }}"),
      );
      expect(text).toContain("ci_run_id:");
      expect(text).not.toMatch(/^ {2}push:/m);
      expect(text).not.toContain("paths:");
      expect(text).toContain("queue: max");
    });
  }
  it("publishes npm and GitHub independently from the prepared artifact", () => {
    const text = read("release.yml");
    expect(text).toContain("group: release-main");
    expect(text).toContain("id-token: write");
    expect(text.match(/needs: \[source, prepare\]/g)).toHaveLength(2);
    expect(text.match(/fail-fast: false/g)).toHaveLength(2);
    expect(text).toContain('release-main.mjs npm "$PACKAGE"');
    expect(text).toContain('release-main.mjs github "$PACKAGE"');
    expect(text).toContain("name: ${{ needs.prepare.outputs.artifact }}");
    expect(text).toContain("$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT");
    expect(secretsOf(text)).toEqual(["NPM_TOKEN"]);
  });
});

describe("production queue lease", () => {
  it("is dispatched on main with no credentials and a bounded lifetime", () => {
    const lease = read("infrastructure-lease.yml");
    expect(lease).toContain("workflow_dispatch:");
    expect(lease).toContain("github.ref == 'refs/heads/main'");
    expect(lease).toContain("timeout-minutes: 40");
    expect(lease).not.toMatch(/environment:|checkout/);
    expect(secretsOf(lease)).toEqual([]);
  });

  it("keeps the Workspace bootstrap out of all Web workflows", () => {
    for (const name of readdirSync(DIR)) {
      expect(read(name)).not.toMatch(/environment: infrastructure/);
      expect(secretsOf(read(name))).not.toContain("GH_ADMIN_TOKEN");
    }
  });
});
