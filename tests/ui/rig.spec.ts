import { expect, test, type Page } from "@playwright/test";
import { acceptAndSetUp, activeStepKey, activeStepNumber, completeActive, holdableChanges, holdChanges, openFresh, openSetting, runUntil, SURVIVAL_VALUES, withModel } from "./app";

test.use(withModel);

const equipment = (page: Page) => page.getByRole("region", { name: "3D equipment" });
const button = (page: Page, name: string) => equipment(page).getByRole("button", { name, exact: true });
const group = (page: Page, name: string) => equipment(page).getByRole("group", { name, exact: true });

/** Settings > Unit and rig, the one place the saved rig is changed. */
const setup = (page: Page) => page.getByRole("region", { name: "Unit and rig" });
async function setUpRig(page: Page, part: "Unit parts" | "Tanks & BCD" = "Unit parts") {
  await openSetting(page, "Unit and rig");
  await setup(page).getByRole("button", { name: part, exact: true }).click();
}
/** Every change is written before a reload: the setup says it is busy while one is waiting. */
const written = (page: Page) => expect(setup(page).getByRole("group", { name: "Equipment setup" })).toHaveAttribute("aria-busy", "false");

/** Whether this browser can draw the model at all. The fallback has tests of its own. */
const drawn = (page: Page) => page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"));
async function withoutWebGL(page: Page) {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value(this: HTMLCanvasElement, type: string, ...args: unknown[]) {
        return type === "webgl2" ? null : Reflect.apply(original, this, [type, ...args]);
      },
    });
  });
}

/** A browser that says it would draw 3D far too slowly, as one without a graphics card does. */
async function slowWebGL(page: Page) {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value(this: HTMLCanvasElement, type: string, options?: WebGLContextAttributes) {
        return type === "webgl2" && options?.failIfMajorPerformanceCaveat ? null : Reflect.apply(original, this, [type, options]);
      },
    });
  });
}

/** Starts a list from Today, whose card also starts the one that comes next. */
const startList = (page: Page, list: string) => page.getByRole("region", { name: "All lists" }).getByRole("button", { name: `Start ${list}`, exact: true }).click();
/** The stage of a run, with the model once it is there, and the words under it. */
const stage = (page: Page) => page.locator(".bf-stage");
const live = (page: Page) => expect(stage(page)).toHaveAttribute("data-model", "live");
const shown = (page: Page) => stage(page).locator(".bf-stage__name");
/** How much of the model's picture has the gold of the parts a step is about, from 0 to 1. */
async function gold(page: Page): Promise<number> {
  const picture = (await stage(page).locator("canvas").screenshot()).toString("base64");
  return page.evaluate(async (picture) => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(picture), byte => byte.charCodeAt(0))]));
    const pen = new OffscreenCanvas(64, 64).getContext("2d")!;
    pen.drawImage(image, 0, 0, 64, 64);
    const { data } = pen.getImageData(0, 0, 64, 64);
    let count = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] > 150 && data[i] - data[i + 2] > 60) count += 1;
    return count / (data.length / 4);
  }, picture);
}
/** A graphics card that compiles on its own time and can be asked whether it is done, as on most phones. The test machines have none. */
async function askedCard(page: Page, answers: boolean) {
  await page.addInitScript((answers) => {
    const DONE = 0x91b1, linked = new WeakMap<WebGLProgram, number>(), card = WebGL2RenderingContext.prototype;
    const { getExtension, getProgramParameter, linkProgram } = card;
    Object.assign(card, {
      getExtension(this: WebGL2RenderingContext, name: string): unknown {
        return name === "KHR_parallel_shader_compile" ? { COMPLETION_STATUS_KHR: DONE } : getExtension.call(this, name);
      },
      linkProgram(this: WebGL2RenderingContext, program: WebGLProgram) {
        linked.set(program, performance.now());
        linkProgram.call(this, program);
      },
      getProgramParameter(this: WebGL2RenderingContext, program: WebGLProgram, name: number): unknown {
        return name === DONE ? answers && performance.now() - linked.get(program)! > 150 : getProgramParameter.call(this, program, name);
      },
    });
  }, answers);
}

/** The explorer from Status, whose button opens it as a screen of its own. */
async function openExplorer(page: Page) {
  await page.goto("/#/status");
  await page.getByRole("button", { name: "Explore in 3D" }).click();
}

async function explore(page: Page) {
  await page.goto("/");
  await acceptAndSetUp(page, "Second generation");
  const shortcut = page.getByRole("button", { name: /Explore in 3D/ });
  await expect(shortcut).toContainText("Illustration only. The model cannot verify installation.");
  await expect(shortcut).toHaveAccessibleDescription("Illustration only. The model cannot verify installation.");
  await shortcut.click();
  await expect(equipment(page)).toContainText("Gen 2");
}

test("camera moves change the rendered unit and picking selects geometry", async ({ page }) => {
  await explore(page);
  const supported = await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"));
  test.skip(!supported, "This browser has no WebGL 2 context. The fallback has a separate test.");
  await expect(group(page, "Camera")).toBeVisible();
  const canvas = equipment(page).locator("canvas");
  const capture = () => canvas.screenshot();
  const before = await capture();
  await button(page, "Zoom in").click();
  await expect.poll(async () => (await capture()).equals(before)).toBe(false);
  const zoomed = await capture();
  await button(page, "Rotate left").click();
  await expect.poll(async () => (await capture()).equals(zoomed)).toBe(false);
  await button(page, "Reset camera").click();
  await canvas.click();
  await expect(button(page, "Isolate")).toBeVisible();
  await expect(equipment(page).getByRole("combobox", { name: /Component/ })).not.toHaveValue("");
  // Exercise real context loss when the browser offers the WebGL testing extension.
  const lost = await canvas.evaluate(element => {
    const gl = (element as HTMLCanvasElement).getContext("webgl2");
    const extension = gl?.getExtension("WEBGL_lose_context");
    extension?.loseContext();
    return !!extension;
  });
  if (lost) {
    await button(page, "Retry 3D").click();
    await expect(group(page, "Camera")).toBeVisible();
    await expect(button(page, "Isolate")).toBeVisible();
  }
});

test("the explorer is a screen of its own, without Status, and goes back to where it was opened", async ({ page }) => {
  await explore(page);
  await expect(page).toHaveURL(/#\/explorer$/);
  await expect(page.getByRole("heading", { level: 1, name: "Rig explorer" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Status" })).toHaveCount(0);
  await expect(page.locator(".bf-status, .bf-stage")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Primary" })).toHaveCount(0);
  await page.getByRole("link", { name: "Today" }).click();
  await expect(page).toHaveURL(/#\/today$/);
  await openExplorer(page);
  await page.getByRole("link", { name: "Status" }).click();
  await expect(page).toHaveURL(/#\/status$/);
  await expect(page.getByRole("heading", { name: "Oxygen readings" })).toBeVisible();
  await openExplorer(page);
  await equipment(page).getByRole("combobox", { name: /Component/ }).selectOption("power");
  await button(page, "View electronics records").click();
  await expect(page).toHaveURL(/#\/status$/);
  await expect(page.getByRole("heading", { name: "Batteries" })).toBeVisible();
});

test("selecting a part never moves the model, in Unit, Rig, or Diver", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await explore(page);
  test.skip(!await drawn(page), "Requires WebGL 2.");
  await expect(group(page, "Camera")).toBeVisible();
  const canvas = equipment(page).locator("canvas");
  const component = equipment(page).getByRole("combobox", { name: /Component/ });
  for (const stage of ["Unit", "Rig", "Diver"]) {
    await group(page, "View stage").getByRole("button", { name: stage }).click();
    // Off the opening view, so a camera that went back to it would show.
    await button(page, "Zoom out").click();
    await button(page, "Rotate left").click();
    const before = await canvas.screenshot();
    await component.selectOption("dsv");
    await expect.poll(async () => (await canvas.screenshot()).equals(before), stage).toBe(false);
    await component.selectOption("");
    await expect.poll(async () => (await canvas.screenshot()).equals(before), stage).toBe(true);
  }
});

test("the diver can be prone on a phone and keeps that pose through a resize and camera reset", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await explore(page);
  test.skip(!await drawn(page), "Requires WebGL 2.");
  await expect(group(page, "Camera")).toBeVisible();
  const pose = group(page, "Diver pose");
  const face = equipment(page).locator(".rig-caption span").first();
  await expect(pose).toHaveCount(0);
  await group(page, "View stage").getByRole("button", { name: "Diver" }).click();
  await expect(pose.getByRole("button", { name: "Auto" })).toHaveAttribute("aria-pressed", "true");
  const prone = pose.getByRole("button", { name: "Prone" });
  await prone.click();
  await expect(face).toHaveText("Diver’s left");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.setViewportSize({ width: 1440, height: 1024 });
  await button(page, "Rear view").click();
  await expect(face).toHaveText("Rear");
  await button(page, "Reset camera").click();
  await expect(face).toHaveText("Diver’s left");
  await expect(prone).toHaveAttribute("aria-pressed", "true");
  await pose.getByRole("button", { name: "Upright" }).click();
  await expect(face).toHaveText("Front");
  await button(page, "Unit").click();
  await expect(pose).toHaveCount(0);
});

test("the unit, pockets, and valves open on their corresponding faces", async ({ page }) => {
  await explore(page);
  test.skip(!await drawn(page), "Requires WebGL 2.");
  await expect(group(page, "Camera")).toBeVisible();
  const rig = equipment(page);
  const face = rig.locator(".rig-caption span").first();
  const choose = (name: string) => rig.getByRole("combobox", { name: /Component/ }).selectOption(name);
  const press = (name: string) => button(page, name).click();
  await expect(face).toHaveText("Front");
  await choose("bag");
  await press("Unzip rear pocket");
  await expect(face).toHaveText("Rear");
  await press("Front view");
  await expect(face).toHaveText("Front");
  await press("Rear view");
  await press("Unzip front pocket");
  await expect(face).toHaveText("Front");
  await expect(button(page, "Zip rear pocket")).toHaveAttribute("aria-pressed", "true");
  // Selecting a part leaves the camera where it is. Focus part turns to it.
  await choose("opv");
  await expect(face).toHaveText("Front");
  await press("Focus part");
  await expect(face).toHaveText("Diver’s right");
  await press("Reset camera");
  await expect(face).toHaveText("Front");
  await choose("oxygenMav");
  await press("Focus part");
  await expect(face).toHaveText("Diver’s right");
  await choose("diluent");
  await expect(face).toHaveText("Diver’s right");
  await press("Focus part");
  await expect(face).toHaveText("Diver’s left");
  await choose("dsv");
  await press("Focus part");
  await expect(face).toHaveText("Rear");
  await press("Reset camera");
  await expect(face).toHaveText("Front");
  await choose("electronics");
  await press("Open cover");
  await expect(face).toHaveText("Rear");
  await choose("bag");
  await expect(button(page, "Close cover")).toHaveAttribute("aria-pressed", "true");
  await press("Front view");
  await press("Focus part");
  await expect(face).toHaveText("Rear");
  await press("Close cover");
  await expect(button(page, "Open cover")).toHaveAttribute("aria-pressed", "false");
});

test("assembly playback follows the focused step without advancing it or writing to the tray", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await acceptAndSetUp(page, "Second generation");
  test.skip(!await drawn(page), "Requires WebGL 2.");
  await startList(page, "Build");
  await runUntil(page, "9");
  const preview = stage(page);
  const position = page.getByRole("slider", { name: "Step motion position" });
  await expect(preview).toContainText("Cartridge, as recorded in this checklist.");
  await expect(position).toHaveValue("100");
  await expect(preview.getByRole("button", { name: /step motion/ })).toHaveCount(0);
  const canvas = preview.locator("canvas");
  const seated = await canvas.screenshot();
  await position.press("Home");
  await expect(position).toHaveValue("0");
  await expect.poll(async () => (await canvas.screenshot()).equals(seated)).toBe(false);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await preview.getByRole("button", { name: "Play step motion" }).click();
  const pause = preview.getByRole("button", { name: "Pause step motion" });
  await pause.click();
  await expect(preview.getByRole("button", { name: "Play step motion" })).toBeVisible();
  await position.press("End");
  const replay = preview.getByRole("button", { name: "Replay step motion" });
  await replay.click();
  await expect(pause).toBeVisible();
  await expect(replay).toBeVisible({ timeout: 8000 });
  expect(await activeStepNumber(page)).toBe(9);
  await completeActive(page);
  await expect(shown(page)).toHaveText("Bore plug, EAC");
  await expect(position).toBeVisible();
  await position.press("End");
  await expect(replay).toBeVisible();
  await position.press("Home");
  await expect(position).toHaveValue("0");
  await expect(preview.getByRole("button", { name: "Play step motion" })).toBeVisible();
  await position.press("End");
  await expect(position).toHaveValue("100");
  await expect(replay).toBeVisible();
  expect(await activeStepNumber(page)).toBe(10);
  await completeActive(page);
  await expect(shown(page)).toHaveText("Head");
  await expect(position).toBeVisible();
  await openExplorer(page);
  await button(page, "Checklist").click();
  await expect(equipment(page)).toContainText("Step 11 · Head & connections");
  await position.press("Home");
  await button(page, "Parts").click();
  await expect(position).toHaveCount(0);
  await expect(equipment(page).locator(".rig-tray")).toHaveCount(0);
  await button(page, "Checklist").click();
  await button(page, "Return to checklist").click();
  expect(await activeStepNumber(page)).toBe(11);
  expect(errors).toEqual([]);
});

test("Build replays each seal separately and keeps the bottle name accessible on a phone", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await acceptAndSetUp(page, "First generation");
  test.skip(!await drawn(page), "Requires WebGL 2.");
  await startList(page, "Build");
  await runUntil(page, "11");
  const preview = stage(page);
  const motion = preview.getByRole("group", { name: "Step motion" });
  const label = preview.locator(".rig-playback__label");
  const slider = preview.getByRole("slider", { name: "Step motion position" });
  for (const [step, name, detail] of [[11, "Head", "Premix tube O-ring"], [12, "Lid", "Water trap"]] as const) {
    await expect(shown(page)).toHaveText(name);
    await expect(slider).toHaveValue("100");
    await expect(label).toHaveText(name);
    await slider.press("Home");
    await expect(label).toHaveText("as needed");
    await expect(motion).toHaveAccessibleDescription("Tribolube 71, as needed");
    const start = await preview.locator("canvas").screenshot();
    await slider.press("End");
    await expect.poll(async () => (await preview.locator("canvas").screenshot()).equals(start)).toBe(false);
    const seated = await preview.locator("canvas").screenshot();
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await preview.getByRole("button", { name: "Zoom in" }).click();
    await preview.getByRole("button", { name: "Replay step motion" }).click();
    await expect(label).toHaveText("as needed");
    await preview.getByRole("button", { name: "Rotate left" }).click();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(slider).toHaveValue("100");
    await expect.poll(async () => (await preview.locator("canvas").screenshot()).equals(seated)).toBe(true);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.setViewportSize({ width: 390, height: 844 });
    await preview.getByRole("button", { name: "Replay step motion" }).click();
    await preview.getByRole("button", { name: "Pause step motion" }).click();
    await expect(label).toHaveText("as needed");
    await expect(motion).toHaveAccessibleDescription("Tribolube 71, as needed");
    await expect(label).toBeInViewport({ ratio: 1 });
    await page.getByRole("button", { name: "Enlarge 3D" }).click();
    await slider.press("Home");
    for (let i = 0; i < 5; i++) await slider.press("PageUp");
    await expect(label).toHaveText(detail);
    await expect(motion).toHaveAccessibleDescription("");
    expect(await activeStepNumber(page)).toBe(step);
    await page.getByRole("button", { name: "Shrink 3D" }).click();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 1440, height: 1024 });
    await completeActive(page);
  }
  await page.getByRole("button", { name: "Continue to Oxygen calibration" }).click();
  await expect(preview.getByRole("group", { name: "Step motion" })).toHaveCount(0);
  expect(await activeStepNumber(page)).toBe(13);
});

test("Build 17 and 20 replay both bag seals before the canister or hoses move", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await acceptAndSetUp(page, "Second generation");
  test.skip(!await drawn(page), "Requires WebGL 2.");
  await startList(page, "Build");
  const preview = stage(page);
  const motion = preview.getByRole("group", { name: "Step motion" });
  const slider = motion.getByRole("slider");
  const label = motion.locator(".rig-playback__label");
  for (const [step, part] of [[17, "Canister"], [20, "Loop hoses"]] as const) {
    await runUntil(page, String(step));
    await expect(slider).toHaveValue("100");
    await expect(label).toHaveText(part);
    await expect(motion).toHaveAccessibleDescription("");
    await slider.press("Home");
    await slider.press("PageUp");
    await expect(label).toHaveText("Exhale seal");
    await expect(motion).toHaveAccessibleDescription("Exhale seal on the bag, Tribolube 71");
    const exhale = await preview.locator("canvas").screenshot();
    for (let i = 0; i < 4; i++) await slider.press("PageUp");
    await expect(label).toHaveText("Inhale seal");
    await expect(motion).toHaveAccessibleDescription("Inhale seal on the bag, Tribolube 71");
    await expect.poll(async () => (await preview.locator("canvas").screenshot()).equals(exhale)).toBe(false);
    await slider.press("End");
    await expect(label).toHaveText(part);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    // Set by the slider, not by a pause in time: the motion runs in real time, and a slow machine pauses it late.
    await slider.press("Home");
    await slider.press("PageUp");
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(label).toHaveText("Exhale seal");
    await expect(label).toBeInViewport({ ratio: 1 });
    await motion.getByRole("button", { name: "Play step motion" }).click();
    await motion.getByRole("button", { name: "Pause step motion" }).click();
    expect(await activeStepNumber(page)).toBe(step);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 1440, height: 1024 });
    await expect(slider).toHaveValue("100");
    await completeActive(page);
    if (step === 17) await expect(motion).toHaveCount(0);
    else await expect(motion).toHaveAccessibleDescription("");
  }
});

test("a run shows the live model on a phone, which can enlarge it and keeps it from step to step", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await acceptAndSetUp(page, "Second generation");
  test.skip(!await drawn(page), "Requires WebGL 2.");
  await startList(page, "Quick check");
  await live(page);
  const canvas = stage(page).locator("canvas");
  const camera = stage(page).getByRole("group", { name: "Camera" });
  const height = async () => (await canvas.boundingBox())!.height;
  // The model stands where the still picture was, and says what it is.
  await expect(stage(page).locator("img")).toHaveCount(0);
  await expect(stage(page)).toContainText("Illustration only");
  await expect(camera).toBeHidden();
  const small = await height();
  // A finger that moves down the picture scrolls the page.
  await expect(canvas).toHaveCSS("touch-action", "pan-y");
  await canvas.evaluate(node => { node.setAttribute("data-first", ""); });

  await page.getByRole("button", { name: "Enlarge 3D" }).click();
  await expect(camera).toBeVisible();
  await expect(stage(page).getByRole("slider", { name: "Step motion position" })).toBeVisible();
  await expect(canvas).toHaveCSS("touch-action", "none");
  expect(await height()).toBeGreaterThan(small * 1.3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await completeActive(page, SURVIVAL_VALUES);
  await expect(shown(page)).toHaveText("Oxygen cylinder, Gauge, Tanks");
  await expect(canvas).toHaveAttribute("data-first", "");
  await page.getByRole("button", { name: "Shrink 3D" }).click();
  await expect(camera).toBeHidden();
  await expect(page.getByRole("button", { name: "Complete this step" })).toBeInViewport({ ratio: 1 });
  expect(errors).toEqual([]);
});

test("the Quick check shows the scrubber in its parts, the gauge with the cylinder, and the loop swelling and drawing in", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  // With reduced motion every clip stands at its end until the diver moves it.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await acceptAndSetUp(page, "Second generation");
  test.skip(!await drawn(page), "Requires WebGL 2.");
  await startList(page, "Quick check");
  const canvas = stage(page).locator("canvas");
  const motion = stage(page).getByRole("group", { name: "Step motion" });
  const position = motion.getByRole("slider");
  const changed = (from: Buffer) => expect.poll(async () => (await canvas.screenshot()).equals(from)).toBe(false);
  await live(page);
  await expect(shown(page)).toHaveText("Scrubber");
  await expect(stage(page)).toContainText("Cartridge, as in your rig setup.");
  await expect(motion).toContainText("Parts");
  await expect(position).toHaveValue("100");
  const apart = await canvas.screenshot();
  await position.press("Home");
  await changed(apart);

  await completeActive(page, SURVIVAL_VALUES);
  await expect(shown(page)).toHaveText("Oxygen cylinder, Gauge, Tanks");
  await expect(motion).toHaveCount(0);
  await expect.poll(() => gold(page)).toBeGreaterThan(.05);

  await completeActive(page, SURVIVAL_VALUES);
  await expect(shown(page)).toHaveText("DSV, Hoses");
  await expect(motion).toContainText("Negative");
  const drawnIn = await canvas.screenshot();
  await position.fill("36");
  await expect(motion).toContainText("Positive");
  await changed(drawnIn);
  // Moving the model records nothing and completes nothing.
  expect(await activeStepKey(page)).toBe("#3");
  expect(errors).toEqual([]);
});

test("the wheel scrolls the page over the model on a phone, and zooms the model beside the step", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await acceptAndSetUp(page, "Second generation");
  test.skip(!await drawn(page), "Requires WebGL 2.");
  await startList(page, "Quick check");
  await live(page);
  const canvas = stage(page).locator("canvas");
  const wheel = async () => {
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 120);
  };
  const scrolled = () => page.evaluate(() => scrollY);
  await wheel();
  await expect.poll(scrolled).toBeGreaterThan(0);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => { scrollTo(0, 0); });
  const before = await canvas.screenshot();
  await wheel();
  await expect.poll(async () => (await canvas.screenshot()).equals(before)).toBe(false);
  expect(await scrolled()).toBe(0);
});

test("a run without WebGL keeps the still picture of each step's parts, and goes on as ever", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await withoutWebGL(page);
  await page.goto("/");
  await acceptAndSetUp(page, "Second generation");
  await startList(page, "Quick check");
  const picture = stage(page).locator("img");
  await expect(shown(page)).toHaveText("Scrubber");
  const scrubber = await picture.getAttribute("src");
  await completeActive(page, SURVIVAL_VALUES);
  await expect(shown(page)).toHaveText("Oxygen cylinder, Gauge");
  await expect(picture).toBeVisible();
  expect(await picture.getAttribute("src")).not.toBe(scrubber);
  // The device cannot draw the model, so nothing offers it.
  await expect(stage(page).locator("canvas")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /3D$/ })).toHaveCount(0);
  await completeActive(page, SURVIVAL_VALUES);
  await expect(shown(page)).toHaveText("DSV, Hoses");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("setup, Today, Status, and History show the live unit, and a phone's setup loads none", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  test.skip(!await drawn(page), "Requires WebGL 2.");
  await live(page);
  await expect(stage(page)).toContainText("Illustration only");
  await page.getByRole("button", { name: "I have read this and accept it" }).click();
  await page.getByRole("radio", { name: "Second generation" }).check({ force: true });
  await expect(stage(page).locator(".bf-stage__figure")).toBeHidden();
  await page.setViewportSize({ width: 1440, height: 900 });
  await live(page);
  await page.getByRole("radio", { name: "bar", exact: true }).check({ force: true });
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Today" })).toBeVisible();
  await live(page);
  await expect(stage(page).locator("img")).toHaveCount(0);
  // Beside Today the wheel scrolls the page, as it did over the picture.
  await stage(page).locator("canvas").hover();
  await page.mouse.wheel(0, 300);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const screen of ["status", "history"]) {
    await page.goto(`/#/${screen}`);
    await expect(page.getByRole("heading", { level: 1, name: new RegExp(screen, "i") })).toBeVisible();
    // The address keeps the scroll of the screen before, and a model out of sight does not load.
    await page.evaluate(() => { scrollTo(0, 0); });
    await live(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  }
});

for (const [device, limit] of [["without WebGL", withoutWebGL], ["that draws 3D too slowly", slowWebGL]] as const) {
  test(`a browser ${device} keeps the still picture on every screen, and offers no 3D there`, async ({ page }) => {
    await limit(page);
    await page.goto("/");
    await expect(stage(page).locator("img.bf-stage__picture")).toBeVisible();
    await acceptAndSetUp(page, "Second generation");
    await expect(stage(page).locator("img")).toBeVisible();
    // Longer than a model waits before it loads.
    await page.waitForTimeout(1000);
    await expect(page.locator("canvas")).toHaveCount(0);
    await startList(page, "Quick check");
    await expect(shown(page)).toHaveText("Scrubber");
    await page.waitForTimeout(1000);
    await expect(page.locator("canvas")).toHaveCount(0);
    await expect(stage(page).getByRole("button", { name: /3D$/ })).toHaveCount(0);
  });
}

test("a phone that takes the graphics from a run gets the still picture, and the model again when the page returns", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await acceptAndSetUp(page, "Second generation");
  test.skip(!await drawn(page), "Requires WebGL 2.");
  await startList(page, "Quick check");
  await live(page);
  const lost = await stage(page).locator("canvas").evaluate(node => {
    const extension = (node as HTMLCanvasElement).getContext("webgl2")?.getExtension("WEBGL_lose_context");
    extension?.loseContext();
    return !!extension;
  });
  test.skip(!lost, "Requires the extension that takes the graphics away.");
  await expect(stage(page).getByRole("button", { name: "Retry 3D" })).toBeVisible();
  await expect(stage(page).locator("img")).toBeVisible();
  await expect(shown(page)).toHaveText("Scrubber");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await live(page);
  await expect(stage(page).locator("img")).toHaveCount(0);
});

for (const answers of [true, false]) {
  test(`the model follows the steps on a graphics card that ${answers ? "says when it is done compiling" : "never says that it is done compiling"}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await askedCard(page, answers);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await acceptAndSetUp(page, "Second generation");
    test.skip(!await drawn(page), "Requires WebGL 2.");
    await startList(page, "Quick check");
    await expect(stage(page)).toHaveAttribute("data-model", "live", { timeout: 15_000 });
    expect(await gold(page)).toBeLessThan(.03);
    await completeActive(page, SURVIVAL_VALUES);
    await expect(shown(page)).toHaveText("Oxygen cylinder, Gauge, Tanks");
    await expect.poll(() => gold(page), { timeout: 15_000 }).toBeGreaterThan(.05);
    expect(errors).toEqual([]);
  });
}

test("detached parts stay in the tray through stage changes, inspection and reassembly", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await explore(page);
  const rig = equipment(page);
  const component = rig.getByRole("combobox", { name: /Component/ });
  await expect(component.locator("option")).toHaveCount(21);
  await button(page, "Explode").click();
  await expect(rig.getByRole("slider")).toHaveValue("100");
  await component.selectOption("cells");
  await button(page, "Isolate").click();
  const individual = rig.getByRole("combobox", { name: "Individual part" });
  await individual.selectOption("Cell 1");
  await button(page, "Detach").click();
  const attach = button(page, "Attach · Oxygen cells · Cell 1");
  await expect(attach).toBeEnabled();
  await component.selectOption("head");
  await individual.selectOption("Sensor plate");
  await button(page, "Detach").click();
  await expect(rig).toContainText("Parts tray · 2");
  await expect(button(page, "Oxygen cells · Cell 1")).toBeDisabled();
  await group(page, "View stage").getByRole("button", { name: "Diver" }).click();
  await group(page, "Visible layers").getByRole("button", { name: "Diver" }).click();
  await expect(group(page, "View stage").getByRole("button", { name: "Rig" })).toHaveAttribute("aria-pressed", "true");
  await button(page, "Assemble").click();
  await button(page, "Attach · Head & connections · Sensor plate").click();
  await expect(rig).toContainText("Parts tray · 1");
  await attach.click();
  await expect(rig.locator(".rig-tray")).toHaveCount(0);
  await component.selectOption("solenoid");
  await expect(button(page, "Detach")).toHaveCount(0);
  await button(page, "Isolate").click();
  await expect(button(page, "Rebreather")).toBeDisabled();
  await expect(rig.getByRole("slider")).toBeHidden();
  await button(page, "Tanks").click();
  await expect(button(page, "Tanks")).toHaveAttribute("aria-pressed", "true");
  expect(errors).toEqual([]);
});

test("integrated assemblies stay attached while their controls and removable details work", async ({ page }) => {
  await explore(page);
  const rig = equipment(page);
  const component = rig.getByRole("combobox", { name: /Component/ });
  const individual = rig.getByRole("combobox", { name: "Individual part" });
  const press = (name: string) => button(page, name).click();
  for (const part of ["bag", "mounts", "opv", "oxygenMav", "diluent", "solenoid", "electronics", "counterlungs"]) {
    await component.selectOption(part);
    await expect(button(page, "Detach")).toHaveCount(0);
  }
  await expect(individual.locator("option")).toHaveCount(3);
  await expect(individual).not.toContainText(/counterlung|O-ring/i);
  await component.selectOption("bag");
  await press("Unzip front pocket");
  await expect(button(page, "Unzip rear pocket")).toHaveAttribute("aria-pressed", "false");
  await press("Unzip rear pocket");
  await press("Zip front pocket");
  await expect(button(page, "Zip rear pocket")).toHaveAttribute("aria-pressed", "true");
  await press("Zip rear pocket");
  await press("Open cover");
  await component.selectOption("mounts");
  for (const position of ["left shoulder", "right shoulder", "left waist", "right waist"]) {
    await press("Unclip " + position);
    await expect(button(page, "Clip " + position)).toHaveAttribute("aria-pressed", "true");
  }
  await component.selectOption("bag");
  await press("Close cover");
  await component.selectOption("opv");
  await press("Pull cord");
  await component.selectOption("electronics");
  await press("Slide out SOLO");
  await press("Slide out OBOE");
  await expect(rig.locator(".rig-tray")).toHaveCount(0);
  await component.selectOption("head");
  await expect(individual).not.toContainText(/O-ring|seal/);
  await individual.selectOption("Premix tube");
  await press("Detach");
  await expect(button(page, "Attach · Head & connections · Premix tube")).toBeVisible();
  await component.selectOption("gasLines");
  await expect(button(page, "Slide O₂ shutoff")).toBeDisabled();
  await individual.selectOption("Safety clip");
  await press("Detach");
  await individual.selectOption("Y-block & hoses");
  await press("Slide O₂ shutoff");
  await press("Disconnect solenoid");
  await press("Disconnect MAV");
  await press("Restore all");
  await expect(button(page, "Slide O₂ shutoff")).toBeDisabled();
  await component.selectOption("scrubber");
  await press("Granular");
  await individual.selectOption("Granular absorbent");
  await expect(button(page, "Detach")).toHaveCount(0);
  await press("Empty granules");
  await press("Fill granules");
});

test("the explorer points to the rig setup in Settings and changes none of it", async ({ page }) => {
  await explore(page);
  for (const name of ["Equipment", "Unit parts", "Tanks & BCD"]) await expect(button(page, name)).toHaveCount(0);
  await button(page, "Change the rig setup in Settings").click();
  await expect(page.getByRole("heading", { level: 1, name: "Unit and rig" })).toBeFocused();
  await expect(page).toHaveURL(/#\/settings$/);
  await expect(setup(page)).toContainText("and no list, limit, or reading.");
  // The model is always there, and it says what it is.
  await expect(setup(page).locator("canvas")).toBeVisible();
  await expect(setup(page)).toContainText("Illustration only. The model cannot verify installation.");
  await setup(page).getByRole("button", { name: "Granular" }).click();
  await setup(page).getByRole("button", { name: "Tanks & BCD" }).click();
  await setup(page).getByRole("button", { name: "Sidemount" }).click();
  await written(page);
  await page.getByRole("main").getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Unit and rig / })).toBeFocused();
  await expect(page.getByRole("button", { name: "Unit and rig Gen 2, Sidemount · 2 × LP50" })).toBeVisible();
});

for (const size of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
  test(`the model stays in view beside the last field of Unit and rig at ${size.width.toString()} px`, async ({ page }) => {
    test.slow();
    await page.setViewportSize(size);
    await explore(page);
    await setUpRig(page, "Tanks & BCD");
    const last = setup(page).getByRole("button", { name: "Add a stage", exact: true });
    await last.scrollIntoViewIfNeeded();
    await last.focus();
    const model = setup(page).locator("canvas");
    await expect(model).toBeInViewport({ ratio: 0.95 });
    await expect(last).toBeInViewport({ ratio: 0.95 });
    const [a, b] = [await model.boundingBox(), await last.boundingBox()];
    if (!a || !b) throw new Error("Nothing to measure.");
    expect(a.y + a.height <= b.y || b.x + b.width <= a.x).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(size.width);
  });
}

test("a wide Settings list shows the rig beside it, and a phone loads no model", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await explore(page);
  await setUpRig(page, "Tanks & BCD");
  await setup(page).getByRole("button", { name: "Sidemount" }).click();
  await written(page);
  await page.getByRole("main").getByRole("link", { name: "Settings", exact: true }).click();
  const rig = page.getByRole("region", { name: "My rig" });
  await expect(rig.locator("canvas")).toBeVisible();
  await expect(rig).toContainText("Illustration only. The model cannot verify installation.");
  await expect(rig.locator("dl")).toContainText("Sidemount · 2 × LP50");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("canvas")).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await rig.getByRole("button", { name: "Change the rig" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Unit and rig" })).toBeFocused();
  // It opens at the rig's own fields. The unit itself is beside them, with no saved setup to switch.
  await expect(setup(page).getByRole("combobox", { name: "Setup in use" })).toBeVisible();
  await setup(page).getByRole("button", { name: "Your unit", exact: true }).click();
  await expect(setup(page).getByRole("combobox", { name: "Setup in use" })).toHaveCount(0);
  await expect(setup(page).getByRole("radio", { name: "Second generation" })).toBeChecked();
});

test("saves only the selected unit setup, including the display roles and bag color", async ({ page }) => {
  // Each setup change rebuilds the worn layers; software WebGL takes seconds at each one.
  test.slow();
  await explore(page);
  const rig = equipment(page);
  const field = (name: string) => setup(page).getByRole("combobox", { name });
  const press = (name: string) => setup(page).getByRole("button", { name, exact: true }).click();
  await setUpRig(page);
  await expect(field("Oxygen cylinder")).toHaveValue("AL13");
  await expect(field("Diluent fitting")).toHaveValue("lp");
  await expect(field("Bag color")).toHaveValue("black");
  await expect(field("Controller · right")).toHaveValue("petrel3");
  await expect(field("Secondary display · left")).toHaveValue("hud");
  await field("Controller · right").selectOption("nerd2");
  await field("Bag color").selectOption("blue");
  await field("Diluent fitting").selectOption("qc6");
  await field("Oxygen cylinder").selectOption("LP15");
  await setup(page).getByLabel("Skid plate").check();
  await press("Tanks & BCD");
  await press("Sidemount");
  await press("Unit parts");
  await field("Oxygen cylinder").selectOption("offboard");
  await press("Tanks & BCD");
  await press("Doubles");
  await written(page);
  await page.reload();
  await openExplorer(page);
  await expect(rig).toContainText("Blue · Offboard O₂ · NERD 2 + LED HUD");
  await expect(rig.locator('option[value="oxygen"]')).toBeDisabled();
  await expect(rig.locator('option[value="regulator"]')).toBeDisabled();
  await button(page, "Batteries").click();
  await expect(rig.getByRole("combobox", { name: "Individual part" })).not.toContainText("Controller battery");
  await setUpRig(page);
  await expect(field("Diluent fitting")).toHaveValue("qc6");
  await expect(setup(page).getByLabel("Skid plate")).toBeChecked();
});

test("the optional Halcyon BCD survives reload independently of the bag and tanks", async ({ page }) => {
  await explore(page);
  const rig = equipment(page);
  const bcd = setup(page).getByRole("combobox", { name: "BCD" });
  await setUpRig(page, "Tanks & BCD");
  await expect(bcd).toHaveValue("wing");
  for (const name of ["Backplate & wing", "Jacket", "Back inflate", "Sidemount harness"]) {
    await expect(bcd.getByRole("option", { name, exact: true })).toHaveCount(1);
  }
  await bcd.selectOption("halcyon");
  await expect(setup(page)).toContainText("Blue carbon-fiber backplate with a black Halcyon wing.");
  await written(page);
  await page.reload();
  await openExplorer(page);
  await expect(rig).toContainText("Independent doubles · 2 × LP50 · Halcyon");
  // The visibility controls alone show the BCD by itself.
  const layers = group(page, "Visible layers");
  await layers.getByRole("button", { name: "BCD", exact: true }).click();
  await layers.getByRole("button", { name: "Rebreather", exact: true }).click();
  await expect(rig.locator(".rig-caption")).toContainText("BCD only");
  await setUpRig(page, "Tanks & BCD");
  await expect(bcd).toHaveValue("halcyon");
  await setup(page).getByRole("button", { name: "Unit parts" }).click();
  await expect(setup(page).getByRole("combobox", { name: "Bag color" })).toHaveValue("black");
});

test("only the last setup persists, with independent cylinders and explicit relinking", async ({ page }) => {
  await explore(page);
  const row = async (value: string) => {
    await written(page);
    await page.getByRole("main").getByRole("link", { name: "Settings", exact: true }).click();
    await expect(page.getByRole("button", { name: `Unit and rig Gen 2, ${value}` })).toBeVisible();
    await setUpRig(page, "Tanks & BCD");
  };
  const control = (name: string) => setup(page).getByRole("button", { name, exact: true });
  const press = (name: string) => control(name).click();
  await setUpRig(page, "Tanks & BCD");
  await row("Independent doubles · 2 × LP50");
  await press("Unlink");
  await press("Right · LP50");
  await press("Aluminum");
  await press("80");
  await expect(control("Right · AL80")).toHaveAttribute("aria-pressed", "true");
  await press("Relink");
  await press("Cancel");
  await press("Manifold");
  await expect(control("Unlink")).toHaveCount(0);
  await press("Sidemount");
  const bcd = setup(page).getByRole("combobox", { name: "BCD" });
  await expect(bcd).toHaveValue("sidemount");
  await press("Doubles");
  await expect(control("Manifold")).toHaveAttribute("aria-pressed", "true");
  // Each layout keeps its own cylinders for the visit, also while the unit's fields show.
  await press("Unit parts");
  await press("Tanks & BCD");
  await press("No manifold");
  await expect(control("Right · AL80")).toBeVisible();
  await bcd.selectOption("backInflate");
  await press("Single");
  await expect(control("Manifold")).toHaveCount(0);
  await press("Doubles");
  await expect(control("Right · AL80")).toBeVisible();
  await written(page);
  await page.reload();
  await openExplorer(page);
  await expect(equipment(page)).toContainText("Independent doubles · L LP50 / R AL80 · Back inflate");
  await setUpRig(page, "Tanks & BCD");
  await press("Relink");
  await press("Use right · AL80");
  await row("Independent doubles · 2 × AL80");
  await press("Sidemount");
  await row("Sidemount · 2 × AL80");
});

test("checklist preview follows the active step and never completes it", async ({ page }) => {
  await page.goto("/");
  await acceptAndSetUp(page, "First generation");
  await startList(page, "Build");
  await expect(shown(page)).toHaveText("Hoses, DSV, Counterlungs");
  expect(await activeStepNumber(page)).toBe(1);
  await completeActive(page);
  await expect(shown(page)).toContainText("Oxygen cylinder");
  await openExplorer(page);
  await expect(equipment(page)).toContainText("Gen 1");
  await button(page, "Checklist").click();
  await expect(equipment(page)).toContainText("Step 2 · Oxygen cylinder & valve");
  await button(page, "Inspect part").click();
  await button(page, "Detach").click();
  await button(page, "Checklist").click();
  await expect(equipment(page)).toContainText("Part in tray");
  await button(page, "Return to checklist").click();
  await expect(page.locator("article.bf-step-card[data-state=active]")).toBeVisible();
  expect(await activeStepNumber(page)).toBe(2);
});

test("phone without WebGL can still use the parts list and change equipment", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await withoutWebGL(page);
  await explore(page);
  await expect(button(page, "Retry 3D")).toBeVisible();
  await button(page, "Scrubber").click();
  const part = equipment(page).getByRole("combobox", { name: "Individual part" });
  await expect(part).toContainText("Absorbent cartridge");
  await expect(part).not.toContainText("Wave spring");
  await button(page, "Granular").click();
  await expect(part).toContainText("Wave spring");
  await expect(part).not.toContainText("Absorbent cartridge");
  await part.selectOption("Wave spring");
  await button(page, "Detach").click();
  await button(page, "Restore all").click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await setUpRig(page, "Tanks & BCD");
  await expect(setup(page).getByRole("button", { name: "Retry 3D" })).toBeVisible();
  await setup(page).getByRole("button", { name: "Sidemount" }).click();
  await written(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.reload();
  await openExplorer(page);
  await expect(equipment(page)).toContainText("Sidemount · 2 × LP50");
  await button(page, "Scrubber").click();
  await expect(part).toContainText("Granular absorbent");
  await expect(equipment(page).locator(".rig-tray")).toHaveCount(0);
});

test("filling and analyzing cylinders light the oxygen cylinder and the tanks, shown or noted as hidden", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/");
  await acceptAndSetUp(page, "Second generation");
  test.skip(!await drawn(page), "Requires WebGL 2.");
  await startList(page, "Build");
  await runUntil(page, "2");
  await expect(shown(page)).toHaveText("Oxygen cylinder, Tanks");
  await completeActive(page);
  expect(await activeStepNumber(page)).toBe(3);
  await expect(shown(page)).toHaveText("Oxygen cylinder, Tanks");
  await openExplorer(page);
  await button(page, "Checklist").click();
  await expect(equipment(page)).toContainText("Step 3 · Oxygen cylinder & valve, Tanks");
  await expect(equipment(page).locator(".rig-caption")).toContainText("Oxygen cylinder & valve, Tanks");
  await expect(equipment(page)).toContainText("Tanks hidden");
  await group(page, "Visible layers").getByRole("button", { name: "Tanks", exact: true }).click();
  await expect(equipment(page)).not.toContainText("Tanks hidden");
  expect(errors).toEqual([]);
});

test("the ADV step in Preflight lights both manual add valves", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/");
  await acceptAndSetUp(page, "Second generation");
  test.skip(!await drawn(page), "Requires WebGL 2.");
  await startList(page, "Preflight");
  await page.getByRole("dialog", { name: "Start Preflight with no recent Build or Quick check?" })
    .getByRole("button", { name: "Record the acknowledgement and start" }).click();
  await runUntil(page, "#2");
  await expect(shown(page)).toHaveText("Diluent ADV, Oxygen MAV");
  await openExplorer(page);
  await button(page, "Checklist").click();
  await expect(equipment(page)).toContainText("Diluent ADV / MAV, Oxygen MAV");
  expect(errors).toEqual([]);
});

test("regulators can be hidden, and stage cylinders are added, labeled, and kept across a reload", async ({ page }) => {
  test.slow();
  await explore(page);
  await setUpRig(page, "Tanks & BCD");
  const rig = setup(page);
  const regulators = rig.getByRole("checkbox", { name: "Regulators" });
  await expect(regulators).toBeChecked();
  await regulators.click();
  await expect(regulators).not.toBeChecked();
  await rig.getByRole("button", { name: "Add a stage", exact: true }).click();
  await rig.getByLabel("Stage 1 label").fill("  EAN50 ");
  await rig.getByLabel("Stage 1 label").press("Enter");
  await expect(rig.getByLabel("Stage 1 label")).toHaveValue("EAN50");
  await rig.getByRole("button", { name: "Add a stage", exact: true }).click();
  await rig.getByRole("group", { name: "Stage 2 size", exact: true }).getByRole("button", { name: "AL80" }).click();
  await expect(rig.getByRole("group", { name: "Stage 2 size", exact: true }).getByRole("button", { name: "AL80" })).toHaveAttribute("aria-pressed", "true");
  // A label typed and left by clicking a button is kept along with what the button does.
  await rig.getByLabel("Stage 2 label").fill("O2");
  await rig.getByRole("group", { name: "Stage 2 size", exact: true }).getByRole("button", { name: "AL40" }).click();
  await expect(rig.getByRole("group", { name: "Stage 2 size", exact: true }).getByRole("button", { name: "AL40" })).toHaveAttribute("aria-pressed", "true");
  await expect(rig.getByLabel("Stage 2 label")).toHaveValue("O2");
  await rig.getByRole("group", { name: "Stage 2 size", exact: true }).getByRole("button", { name: "AL80" }).click();
  await expect(rig.getByRole("group", { name: "Stage 2 size", exact: true }).getByRole("button", { name: "AL80" })).toHaveAttribute("aria-pressed", "true");
  // Every change is written before the reload: the setup says it is busy while one is waiting.
  await expect(rig.getByRole("group", { name: "Equipment setup" })).toHaveAttribute("aria-busy", "false");
  await page.reload();
  await setUpRig(page, "Tanks & BCD");
  await expect(rig.getByRole("checkbox", { name: "Regulators" })).not.toBeChecked();
  // The label is stored trimmed, as typed otherwise.
  await expect(rig.getByLabel("Stage 1 label")).toHaveValue("EAN50");
  await expect(rig.getByRole("group", { name: "Stage 2 size", exact: true }).getByRole("button", { name: "AL80" })).toHaveAttribute("aria-pressed", "true");
  await expect(rig.getByLabel("Stage 2 label")).toHaveValue("O2");
  await rig.getByRole("button", { name: "Add a stage", exact: true }).click();
  await expect(rig.getByRole("button", { name: "Add a stage", exact: true })).toHaveCount(0);
  await rig.getByRole("button", { name: "Remove stage 1", exact: true }).click();
  await expect(rig.getByLabel("Stage 1 label")).toHaveValue("O2");
});

test("saved setups are named, switched, renamed, and deleted, each keeping its own rig", async ({ page }) => {
  await page.goto("/");
  await acceptAndSetUp(page, "Second generation");
  await setUpRig(page, "Tanks & BCD");
  const rig = setup(page);
  const press = (name: string) => rig.getByRole("button", { name, exact: true }).click();
  const picker = rig.getByRole("combobox", { name: "Setup in use" });
  const name = rig.getByRole("textbox", { name: "Name of the new setup" });
  await expect(picker).toHaveValue("My rig");
  await expect(rig.getByRole("button", { name: "Delete", exact: true })).toHaveCount(0);

  await press("New setup");
  await expect(name).toBeFocused();
  await press("Create");
  await expect(rig.getByRole("alert")).toContainText("Type a name first.");
  await name.fill("my RIG");
  await name.press("Enter");
  await expect(rig.getByRole("alert")).toContainText("Another setup has that name.");
  await name.fill(" Travel ");
  await name.press("Enter");
  await expect(picker).toHaveValue("Travel");
  await expect(picker).toBeFocused();
  await press("Single");
  // A label typed and left by choosing another setup stays with the setup it was typed for.
  await press("Add a stage");
  await rig.getByLabel("Stage 1 label").fill("EAN50");
  // selectOption alone leaves the focus in the label; a diver's tap or Tab moves it.
  await picker.focus();
  await picker.selectOption("My rig");
  await expect(rig.getByRole("button", { name: "Doubles", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(rig.getByLabel("Stage 1 label")).toHaveCount(0);
  await picker.selectOption("Travel");
  await expect(rig.getByRole("button", { name: "Single", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(rig.getByLabel("Stage 1 label")).toHaveValue("EAN50");

  await press("Rename");
  await rig.getByRole("textbox", { name: "Name of this setup" }).fill("Boat");
  await press("Save");
  await expect(picker).toHaveValue("Boat");
  await page.reload();
  await page.goto("/#/settings");
  await expect(page.getByRole("button", { name: "Unit and rig Gen 2, Boat" })).toBeVisible();
  await openExplorer(page);
  await expect(equipment(page)).toContainText("Single · LP50");

  await setUpRig(page, "Tanks & BCD");
  await expect(picker.getByRole("option")).toHaveText(["Boat", "My rig"]);
  await press("Delete");
  const dialog = page.getByRole("dialog", { name: "Delete Boat?" });
  await expect(dialog.getByRole("button", { name: "Cancel" }).last()).toBeFocused();
  await dialog.getByRole("button", { name: "Delete the setup" }).click();
  await expect(picker).toHaveValue("My rig");
  await expect(picker.getByRole("option")).toHaveCount(1);
  await expect(rig.getByRole("button", { name: "Doubles", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("a setup is not given a name that another tab has used meanwhile", async ({ context }) => {
  // Two tabs, each with the 3D model.
  test.slow();
  await holdableChanges(context);
  const first = await context.newPage();
  await openFresh(first);
  await acceptAndSetUp(first, "Second generation");
  await setUpRig(first);
  const second = await context.newPage();
  await second.goto("/#/settings");
  await setUpRig(second);
  await holdChanges(first);
  await setup(second).getByRole("button", { name: "New setup", exact: true }).click();
  await setup(second).getByRole("textbox", { name: "Name of the new setup" }).fill("Travel");
  await setup(second).getByRole("button", { name: "Create", exact: true }).click();
  await expect(setup(second).getByRole("combobox", { name: "Setup in use" })).toHaveValue("Travel");
  // The first tab still shows one setup.
  await setup(first).getByRole("button", { name: "Rename", exact: true }).click();
  const name = setup(first).locator('input[type="text"][aria-invalid]');
  await name.fill("travel");
  await name.press("Enter");
  await expect(setup(first).getByRole("alert")).toContainText("Another setup has that name.");
  await expect(setup(first).getByRole("combobox", { name: "Setup in use" }).getByRole("option")).toHaveText(["My rig", "Travel"]);
  // Another name is given to the setup it was meant for, not to the one in use by now.
  await name.fill("Local");
  await name.press("Enter");
  await expect(setup(first).getByRole("combobox", { name: "Setup in use" }).getByRole("option")).toHaveText(["Local", "Travel"]);
  await expect(setup(first).getByRole("combobox", { name: "Setup in use" })).toHaveValue("Travel");
});
