import { describe, expect, it } from "vitest";

import {
  checkSentinelInstall, launchdPlist, sentinelCommand, sentinelLaunchdPlist, sentinelServicePlan, sentinelSystemdService, sentinelSystemdTimer,
  sentinelUnitCommand, serviceCommand, servicePlan, shippedSentinelCli, systemdUnit, unstableInstallWarning, type ServiceSpec,
} from "./service-unit.ts";

const spec: ServiceSpec = {
  node: "/usr/bin/node",
  script: "/usr/lib/node_modules/ominibot/cli.js",
  serveArgs: ["--port", "8799", "--data-dir", "/home/omini/.ominibot", "--domain", "omini.example.com", "--no-pair"],
  dataDir: "/home/omini/.ominibot",
  user: "omini",
  home: "/home/omini",
  bindsLowPorts: true,
  label: "agentada",
};

describe("service units", () => {
  it("runs the same serve command, with strip-types only for a checkout", () => {
    expect(serviceCommand(spec)).toEqual(["/usr/bin/node", "/usr/lib/node_modules/ominibot/cli.js", "serve", ...spec.serveArgs]);
    expect(serviceCommand({ ...spec, script: "/srv/OminiBot/server/ominibot.ts" })[1]).toBe("--experimental-strip-types");
  });

  it("renders a systemd unit that restarts, runs as the user, and grants low ports only for --domain", () => {
    const unit = systemdUnit(spec);
    expect(unit).toContain("Description=OminiBot (agentada)");
    expect(unit).toContain("User=omini");
    expect(unit).toContain("Environment=OMINI_DATA_DIR=/home/omini/.ominibot");
    expect(unit).toContain("ExecStart=/usr/bin/node /usr/lib/node_modules/ominibot/cli.js serve --port 8799 --data-dir /home/omini/.ominibot --domain omini.example.com --no-pair");
    expect(unit).toContain("Restart=always");
    expect(unit).toContain("AmbientCapabilities=CAP_NET_BIND_SERVICE");
    expect(unit).toContain("WantedBy=multi-user.target");
    const local = systemdUnit({ ...spec, bindsLowPorts: false, serveArgs: ["--port", "8799", "--data-dir", "/home/omini/.ominibot"] });
    expect(local).not.toContain("CAP_NET_BIND_SERVICE");
    expect(systemdUnit({ ...spec, dataDir: "/home/omini/My Data", serveArgs: ["--data-dir", "/home/omini/My Data"] })).toContain('ExecStart=/usr/bin/node /usr/lib/node_modules/ominibot/cli.js serve --data-dir "/home/omini/My Data"');
  });

  it("renders a launchd agent that keeps the server alive and logs under the data dir", () => {
    const plist = launchdPlist({ ...spec, home: "/Users/omini", dataDir: "/Users/omini/.ominibot" });
    expect(plist).toContain("<string>com.ominibot.serve</string>");
    expect(plist).toContain("<string>/usr/bin/node</string>");
    expect(plist).toContain("<string>serve</string>");
    expect(plist).toContain("<string>omini.example.com</string>");
    expect(plist).toContain("<key>KeepAlive</key>");
    expect(plist).toContain("/Users/omini/.ominibot/logs/service.log");
    expect(launchdPlist({ ...spec, serveArgs: ["--label", "a & b <c>"] })).toContain("<string>a &amp; b &lt;c&gt;</string>");
  });

  it("refuses to point a service at an npx cache, and knows where each platform's file goes", () => {
    expect(unstableInstallWarning("/home/omini/.npm/_npx/abc123/node_modules/ominibot/cli.js")).toMatch(/npm install -g ominibot/);
    expect(unstableInstallWarning("/usr/lib/node_modules/ominibot/cli.js")).toBeNull();
    const linux = servicePlan("linux", "/home/omini/.ominibot");
    expect(linux?.installed).toBe("/etc/systemd/system/ominibot.service");
    expect(linux?.activate.join("\n")).toContain("systemctl enable --now ominibot");
    const mac = servicePlan("darwin", "/Users/omini/.ominibot", "/Users/omini");
    expect(mac?.installed).toBe("/Users/omini/Library/LaunchAgents/com.ominibot.serve.plist");
    expect(mac?.activate.join("\n")).toContain("launchctl bootstrap gui/$(id -u)");
    expect(servicePlan("win32", "C:\\x")).toBeNull();
  });

  it("renders Sentinel as a launchd agent on an interval, under its own label, logging outside the data dir", () => {
    const out = "/Users/omini/Library/Application Support/ominibot-sentinel";
    const sentinel = { node: "/usr/bin/node", script: "/usr/lib/node_modules/ominibot/cli.js", dataDir: "/Users/omini/.ominibot", home: "/Users/omini", out };
    expect(sentinelCommand(sentinel)).toEqual(["/usr/bin/node", "/usr/lib/node_modules/ominibot/cli.js", "sentinel", "--once", "--data-dir", "/Users/omini/.ominibot", "--out", out]);
    expect(sentinelCommand({ ...sentinel, script: "/srv/OminiBot/server/ominibot.ts" })[1]).toBe("--experimental-strip-types");
    const plist = sentinelLaunchdPlist(sentinel);
    expect(plist).toContain("<string>com.ominibot.sentinel</string>");
    expect(plist).toContain("<key>StartInterval</key>\n\t<integer>120</integer>");
    expect(plist).toContain("<string>sentinel</string>");
    expect(plist).not.toContain("KeepAlive");
    expect(plist).toContain(`<string>${out}/sentinel.log</string>`);
    expect(plist).not.toContain(".ominibot/logs");
    const mac = sentinelServicePlan("darwin", out, "/Users/omini");
    expect(mac?.files).toEqual([{ name: "com.ominibot.sentinel.plist", installed: "/Users/omini/Library/LaunchAgents/com.ominibot.sentinel.plist" }]);
    // a path with a space is one argument in the printed commands
    expect(mac?.activate[0]).toBe("mkdir -p /Users/omini/Library/LaunchAgents && cp '/Users/omini/Library/Application Support/ominibot-sentinel/com.ominibot.sentinel.plist' /Users/omini/Library/LaunchAgents/com.ominibot.sentinel.plist");
    expect(mac?.deactivate[0]).toBe("launchctl bootout gui/$(id -u)/com.ominibot.sentinel");
  });

  it("renders Sentinel as a systemd user timer, with no root", () => {
    const sentinel = { node: "/usr/bin/node", script: "/usr/lib/node_modules/ominibot/cli.js", dataDir: "/home/omini/My Data", home: "/home/omini", out: "/home/omini/.local/state/ominibot-sentinel" };
    const unit = sentinelSystemdService(sentinel);
    expect(unit).toContain("Type=oneshot");
    expect(unit).toContain('ExecStart=/usr/bin/node /usr/lib/node_modules/ominibot/cli.js sentinel --once --data-dir "/home/omini/My Data" --out /home/omini/.local/state/ominibot-sentinel');
    expect(unit).not.toContain("User=");
    expect(sentinelSystemdTimer()).toContain("OnUnitActiveSec=120s");
    expect(sentinelSystemdTimer()).toContain("WantedBy=timers.target");
    const linux = sentinelServicePlan("linux", sentinel.out, "/home/omini");
    expect(linux?.files.map((file) => file.installed)).toEqual(["/home/omini/.config/systemd/user/ominibot-sentinel.service", "/home/omini/.config/systemd/user/ominibot-sentinel.timer"]);
    expect(linux?.activate[0]).toContain("cp /home/omini/.local/state/ominibot-sentinel/ominibot-sentinel.service");
    expect(linux?.activate.join("\n")).toContain("systemctl --user enable --now ominibot-sentinel.timer");
    expect(linux?.activate.join("\n")).not.toContain("sudo");
    expect(sentinelServicePlan("win32", "C:\\x")).toBeNull();
  });

  it("finds the CLI the installed desktop app ships, and runs it as Node", () => {
    const app = "/Applications/OminiBot.app/Contents";
    const present = new Set([`${app}/MacOS/OminiBot`, `${app}/Resources/server/ominibot.js`]);
    expect(shippedSentinelCli("darwin", "/Users/omini", (path) => present.has(path))).toEqual({ node: `${app}/MacOS/OminiBot`, script: `${app}/Resources/server/ominibot.js` });
    const user = "/Users/omini/Applications/OminiBot.app/Contents";
    expect(shippedSentinelCli("darwin", "/Users/omini", (path) => path.startsWith(user))?.script).toBe(`${user}/Resources/server/ominibot.js`);
    expect(shippedSentinelCli("linux", "/home/omini", (path) => path.startsWith("/opt/OminiBot/"))).toEqual({ node: "/opt/OminiBot/ominibot", script: "/opt/OminiBot/resources/server/ominibot.js" });
    // an app with its script missing, or one released before Sentinel, is no CLI for it
    expect(shippedSentinelCli("darwin", "/Users/omini", (path) => path.endsWith("MacOS/OminiBot"))).toBeNull();
    expect(shippedSentinelCli("darwin", "/Users/omini", (path) => present.has(path), () => false)).toBeNull();
    expect(shippedSentinelCli("win32", "C:\\Users\\omini", () => true)).toBeNull();

    const spec = { node: `${app}/MacOS/OminiBot`, script: `${app}/Resources/server/ominibot.js`, dataDir: "/Users/omini/.ominibot", home: "/Users/omini", out: "/tmp/s", electronRunAsNode: true };
    expect(sentinelLaunchdPlist(spec)).toContain("<key>ELECTRON_RUN_AS_NODE</key>\n\t\t<string>1</string>");
    expect(sentinelSystemdService(spec)).toContain("Environment=ELECTRON_RUN_AS_NODE=1");
    expect(sentinelLaunchdPlist({ ...spec, electronRunAsNode: false })).not.toContain("ELECTRON_RUN_AS_NODE");
  });

  it("keeps every path one quoted value in the systemd unit, and refuses one no unit can hold", () => {
    const spec = { node: "/usr/bin/node", script: "/srv/omini/cli.js", dataDir: "/home/omini/100% $HOME\\", home: "/home/my omini", out: "/home/my omini/.local/state/ominibot-sentinel" };
    const unit = sentinelSystemdService(spec);
    expect(unit).toContain('Environment="HOME=/home/my omini"');
    // % is no specifier, $ no variable, and the trailing backslash no continuation
    expect(unit).toContain('"/home/omini/100%% $$HOME\\\\"');
    expect(sentinelUnitCommand(unit)).toEqual({ node: "/usr/bin/node", script: "/srv/omini/cli.js" });
    expect(sentinelUnitCommand(sentinelSystemdService({ ...spec, script: "/srv/100% $x/cli.js" }))?.script).toBe("/srv/100% $x/cli.js");
    for (const bad of ["/home/omini\n[Service]\nExecStartPre=/bin/true", "/home/omini\r", "/home/\0omini"]) {
      expect(() => sentinelSystemdService({ ...spec, home: bad })).toThrow(/line break or NUL/);
      expect(() => sentinelLaunchdPlist({ ...spec, dataDir: bad })).toThrow(/line break or NUL/);
    }
  });

  it("reads back what an installed unit runs, and calls it stale when either path is gone", () => {
    const spec = { node: "/opt/node & co/bin/node", script: "/srv/omini/cli.js", dataDir: "/home/omini/My Data", home: "/home/omini", out: "/home/omini/.local/state/ominibot-sentinel" };
    expect(sentinelUnitCommand(sentinelLaunchdPlist(spec))).toEqual({ node: "/opt/node & co/bin/node", script: "/srv/omini/cli.js" });
    expect(sentinelUnitCommand(sentinelSystemdService(spec))).toEqual({ node: "/opt/node & co/bin/node", script: "/srv/omini/cli.js" });
    expect(sentinelUnitCommand("[Service]\nType=oneshot\n")).toBeNull();

    const unit = "/home/omini/.config/systemd/user/ominibot-sentinel.service";
    const timer = "/home/omini/.config/systemd/user/ominibot-sentinel.timer";
    const files = new Map([[unit, sentinelSystemdService(spec)]]);
    const fs = (present: string[]) => ({ exists: (path: string) => files.has(path) || present.includes(path), read: (path: string) => files.get(path)! });
    expect(checkSentinelInstall("linux", "/home/omini", fs([spec.node, spec.script, timer]))).toMatchObject({ status: "ok", unit });
    expect(checkSentinelInstall("linux", "/home/omini", fs([spec.node, timer]))).toMatchObject({ status: "stale", missing: ["/srv/omini/cli.js"] });
    // the service without its timer never runs
    expect(checkSentinelInstall("linux", "/home/omini", fs([spec.node, spec.script]))).toMatchObject({ status: "stale", missing: [timer] });
    expect(checkSentinelInstall("darwin", "/Users/omini", fs([]))).toEqual({ status: "not_installed", unit: "/Users/omini/Library/LaunchAgents/com.ominibot.sentinel.plist" });
    files.set(unit, "garbage");
    expect(checkSentinelInstall("linux", "/home/omini", fs([]))).toEqual({ status: "unreadable", unit });
    expect(checkSentinelInstall("win32", "C:\\Users\\omini", fs([]))).toEqual({ status: "unsupported" });
  });
});
