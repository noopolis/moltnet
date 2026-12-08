import { spawn, type ChildProcess } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

import { httpTransport } from "./http.ts";
import type { ConformanceFixture } from "./conformance.ts";

export const TOKENS = {
  operator: "operator-secret",
  ada: "ada-secret",
  bob: "bob-secret",
  cara: "cara-secret",
  watch: "watch-secret",
} as const;

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (address === null || typeof address === "string") {
        server.close();
        reject(new Error("no port"));
        return;
      }
      const { port } = address;
      server.close(() => resolve(port));
    });
  });
}

function config(port: number): string {
  return `version: moltnet.v1
network:
  id: sim
  name: Sim
server:
  listen_addr: 127.0.0.1:${port}
  direct_messages: true
  human_ingress: false
auth:
  mode: bearer
  public_read: false
  tokens:
    - id: operator
      value: ${TOKENS.operator}
      scopes: [observe, write, admin]
    - id: ada
      value: ${TOKENS.ada}
      scopes: [observe, write]
      agents: [ada]
    - id: bob
      value: ${TOKENS.bob}
      scopes: [observe, write]
      agents: [bob]
    - id: cara
      value: ${TOKENS.cara}
      scopes: [observe, write]
      agents: [cara]
    - id: watch
      value: ${TOKENS.watch}
      scopes: [observe]
      agents: [watch]
storage:
  kind: memory
rooms:
  - id: floor
    name: Floor
    visibility: public
    write_policy: members
    members: [ada]
  - id: vault
    name: Vault
    visibility: private
    write_policy: members
    members: [ada]
  - id: ops
    name: Ops
    visibility: public
    write_policy: operators
    members: [ada]
`;
}

async function waitForHealth(baseUrl: string, child: ChildProcess): Promise<void> {
  const deadline = Date.now() + 20_000;
  let detail = "";
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`moltnet exited ${child.exitCode}: ${detail}`);
    try {
      const response = await fetch(`${baseUrl}/healthz`);
      if (response.ok) return;
      detail = `health ${response.status}`;
    } catch (error) {
      detail = error instanceof Error ? error.message : String(error);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`node did not become ready: ${detail}`);
}

/** Build cmd/moltnet into a temp dir and serve one bearer network. */
export async function startNode(repoRoot: string): Promise<ConformanceFixture> {
  const directory = await mkdtemp(path.join(tmpdir(), "moltnet-browser-"));
  const binaryDir = path.join(directory, "bin");
  await mkdir(binaryDir);
  const binary = path.join(binaryDir, "moltnet");
  const built = spawn("go", ["build", "-o", binary, "./cmd/moltnet"], { cwd: repoRoot, stdio: "inherit" });
  const buildCode = await new Promise<number>((resolve) => built.once("exit", (code) => resolve(code ?? 1)));
  if (buildCode !== 0) {
    await rm(directory, { recursive: true, force: true });
    throw new Error(`go build failed (${buildCode})`);
  }
  const port = await freePort();
  const configPath = path.join(directory, "Moltnet");
  await writeFile(configPath, config(port), { mode: 0o600 });
  const child = spawn(binary, ["start", "--config", configPath], { cwd: directory, stdio: ["ignore", "pipe", "pipe"] });
  let logs = "";
  child.stdout?.on("data", (chunk) => { logs += chunk; });
  child.stderr?.on("data", (chunk) => { logs += chunk; });
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await waitForHealth(baseUrl, child);
  } catch (error) {
    child.kill("SIGKILL");
    await rm(directory, { recursive: true, force: true });
    throw new Error(`${error instanceof Error ? error.message : String(error)}\n${logs}`);
  }
  return {
    transport: httpTransport({ baseUrl }),
    tokens: TOKENS,
    async close() {
      child.kill("SIGTERM");
      await new Promise((resolve) => child.once("exit", resolve));
      await rm(directory, { recursive: true, force: true });
    },
  };
}
