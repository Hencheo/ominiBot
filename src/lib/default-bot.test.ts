import { describe, expect, it } from "vitest";

import { chiefChoices, chiefFor, chiefStepFits, createChiefPatch, hiddenFromSidebar, INTRO_CHIPS, introChips, myDefaultBot, setupSteps, someoneElsesDefaultBot } from "./default-bot";
import { partitionSidebarBots } from "./sidebar-layout";
import type { DefaultBotFields } from "../../shared/default-bot";

const bot = (id: string, fields: DefaultBotFields = {}): DefaultBotFields & { id: string } => ({ id, ...fields });

describe("OminiBot in the sidebar", () => {
  it("leaves out a OminiBot whose Show switch is off, and on a Team Cloud other people's, but keeps the viewer's own", () => {
    const bots = [
      bot("omini", { defaultBot: {} }),
      bot("ada-omini", { defaultBot: { person: "ada@example.com" } }),
      bot("bea-omini", { defaultBot: { person: "bea@example.com" } }),
      bot("writer"),
    ];
    const shown = (viewerEmail: string | null) => partitionSidebarBots(bots, { viewerEmail }).unsectionedBots.map((entry) => entry.id);
    expect(shown("ada@example.com")).toEqual(["omini", "ada-omini", "writer"]);
    expect(shown(null)).toEqual(["omini", "writer"]);
    bots[0] = bot("omini", { defaultBot: {}, sidebarHidden: true });
    expect(shown(null)).toEqual(["writer"]);
    expect(hiddenFromSidebar(bots[0]!, null)).toBe(true);
    expect(someoneElsesDefaultBot(bots[2]!, "ADA@example.com".toLowerCase())).toBe(true);
  });

  it("keeps a regular bot left with OminiBot's Show switch off (demoted while hidden) in the sidebar", () => {
    const bots = [bot("demoted", { sidebarHidden: true }), bot("writer")];
    expect(hiddenFromSidebar(bots[0]!, null)).toBe(false);
    expect(partitionSidebarBots(bots, { viewerEmail: null }).unsectionedBots.map((entry) => entry.id)).toEqual(["demoted", "writer"]);
  });

  it("finds the viewer's own OminiBot: their own on a team, the place's otherwise, none until the viewer is known", () => {
    const team = [bot("ada-omini", { defaultBot: { person: "ada@example.com" } }), bot("writer")];
    expect(myDefaultBot(team, undefined)).toBeUndefined();
    expect(myDefaultBot(team, "ada@example.com")?.id).toBe("ada-omini");
    expect(myDefaultBot(team, "bea@example.com")).toBeUndefined();
    const place = [bot("writer"), bot("omini", { defaultBot: {} })];
    expect(myDefaultBot(place, null)?.id).toBe("omini");
    expect(myDefaultBot(place, "owner@example.com")?.id).toBe("omini");
  });
});

describe("OminiBot's identity is its mark, never its name", () => {
  it("keeps finding a renamed OminiBot for the Settings switch and the sidebar, and keeps it out of the list while its welcome is open", () => {
    const bots = [bot("writer"), { ...bot("omini", { defaultBot: {} }), name: "Jarvis" }];
    expect(myDefaultBot(bots, null)?.id).toBe("omini");
    expect(partitionSidebarBots(bots, { viewerEmail: null }).unsectionedBots.map((entry) => entry.id)).toEqual(["writer", "omini"]);
    expect(partitionSidebarBots(bots, { viewerEmail: null, welcoming: "omini" }).unsectionedBots.map((entry) => entry.id)).toEqual(["writer"]);
  });
});

describe("what OminiBot offers to set up", () => {
  const fresh = { aiReady: false, ownBots: 0, onCloud: false, team: false, remote: false };

  it("in Advanced mode, as on a new install before: an AI, bots, apps, the phone and the Cloud", () => {
    expect(setupSteps(fresh)).toEqual(["ai", "bots", "apps", "phone"]);
    expect(setupSteps({ ...fresh, aiReady: true, onCloud: true })).toEqual(["bots", "apps", "phone"]);
    expect(setupSteps({ ...fresh, ownBots: 3 })).toEqual(["ai"]);
    expect(setupSteps({ ...fresh, team: true })).toEqual([]);
  });

  it("in Simple mode, chips for only what its look around found missing, in order: AI, apps, skills, phone, Cloud", () => {
    expect(introChips(fresh)).toEqual(["ai", "apps", "phone"]);
    expect(introChips({ ...fresh, aiReady: true, importFound: true })).toEqual(["apps", "import", "phone"]);
    expect(introChips({ ...fresh, aiReady: true, appsConnected: true, phonePaired: true })).toEqual([]);
    expect(introChips({ ...fresh, aiReady: true, remote: true })).toEqual(["apps", "phone"]);
    expect(introChips({ ...fresh, aiReady: true, onCloud: true, importFound: false })).toEqual(["apps", "phone"]);
    expect(INTRO_CHIPS).toBe(3);
  });

  it("never offers a bot (the sidebar's + adds one), nor nags a person who is set up or a Team Cloud member", () => {
    expect(introChips(fresh)).not.toContain("bots");
    expect(introChips({ ...fresh, aiReady: true, ownBots: 3, importFound: true })).toEqual([]);
    expect(introChips({ ...fresh, ownBots: 3 })).toEqual(["ai"]);
    expect(introChips({ ...fresh, team: true })).toEqual([]);
  });
});

describe("the first run's Chief step", () => {
  const omini = { id: "omini", defaultBot: {}, chiefOfStaff: true };

  it("shows for a OminiBot not yet introduced, where it is the Chief or there is none", () => {
    expect(chiefStepFits([omini], omini)).toBe(true);
    expect(chiefStepFits([{ ...omini, chiefOfStaff: false }], { ...omini, chiefOfStaff: false })).toBe(true);
  });

  it("is skipped where another bot is the Chief, once OminiBot has met the person, and with no OminiBot", () => {
    const other = { ...omini, chiefOfStaff: false };
    expect(chiefStepFits([other, { id: "research", chiefOfStaff: true }], other)).toBe(false);
    expect(chiefStepFits([{ ...omini, welcomed: true }], { ...omini, welcomed: true })).toBe(false);
    expect(chiefStepFits([{ id: "research" }], undefined)).toBe(false);
  });

  it("keeps a Chief in another department out of it", () => {
    const other = { ...omini, chiefOfStaff: false };
    expect(chiefStepFits([other, { id: "sales", chiefOfStaff: true, section: "Sales" }], other)).toBe(true);
  });
});

describe("who becomes the Chief of Staff on the first run", () => {
  type Candidate = { id: string; defaultBot?: { person?: string }; chiefOfStaff?: boolean; section?: string; hidden?: boolean };
  const omini: Candidate = { id: "omini", defaultBot: {}, chiefOfStaff: true };
  const research: Candidate = { id: "research" };

  it("finds the Chief in OminiBot's own department, never a department's or a hidden one", () => {
    expect(chiefFor([omini, research], omini)?.id).toBe("omini");
    expect(chiefFor([{ ...omini, chiefOfStaff: false }, { ...research, chiefOfStaff: true }], omini)?.id).toBe("research");
    expect(chiefFor([{ ...omini, chiefOfStaff: false }, { id: "sales", section: "Sales", chiefOfStaff: true }], omini)).toBeUndefined();
    expect(chiefFor([{ ...omini, chiefOfStaff: false }, { id: "old", chiefOfStaff: true, hidden: true }], omini)).toBeUndefined();
  });

  it("offers the person's own bots there to choose from, never OminiBot, a hidden bot or someone else's", () => {
    const bots: Candidate[] = [omini, research, { id: "sales", section: "Sales" }, { id: "gone", hidden: true }, { id: "ada-omini", defaultBot: { person: "ada@example.com" } }];
    expect(chiefChoices(bots, omini, null).map((bot) => bot.id)).toEqual(["research"]);
    expect(chiefChoices([omini], omini, null)).toEqual([]);
  });

  it("Create makes OminiBot the Chief only where there is none, and never takes the role from a Chief someone has", () => {
    expect(createChiefPatch({ defaultBot: {} }, undefined)).toEqual({ welcomed: true, chiefOfStaff: true });
    expect(createChiefPatch({ defaultBot: {} }, omini)).toEqual({ welcomed: true });
    expect(createChiefPatch({ defaultBot: {}, sidebarHidden: true }, omini), "back in the sidebar").toEqual({ welcomed: true, sidebarHidden: false });
  });
});
