import { describe, expect, it } from "vitest";

import { cliCommand, cliPrefix } from "./cli-invocation.ts";

describe("cliPrefix", () => {
  it("prints commands the way the CLI was started", () => {
    expect(cliPrefix({}, "/home/me/.npm/_npx/1a2b/node_modules/ominibot/dist-server/ominibot.js")).toBe("npx ominibot");
    expect(cliPrefix({ npm_command: "exec" }, "/repo/node_modules/vitest/vitest.mjs"), "another tool run by npx").toBe("ominibot");
    expect(cliPrefix({ npm_lifecycle_event: "omini" }, "/repo/server/ominibot.ts")).toBe("pnpm omini");
    expect(cliPrefix({ OMINI_CLI_PREFIX: "docker compose exec omini ominibot" }, "/app/dist-server/ominibot.js")).toBe("docker compose exec omini ominibot");
    expect(cliPrefix({}, "/usr/lib/node_modules/ominibot/dist-server/ominibot.js")).toBe("ominibot");
    expect(cliCommand("pair", {}, "C:\\Users\\me\\AppData\\Local\\npm-cache\\_npx\\9\\node_modules\\ominibot\\x.js")).toBe("npx ominibot pair");
  });
});
