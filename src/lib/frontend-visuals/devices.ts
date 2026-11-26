// ────────────────────────────────────────────────────────────────────────────
// What a screen is drawn as.
//
// The first version drew everything as a 1440px desktop window with a 240px
// sidebar — including, in principle, the iOS app and the browser extension. A
// phone screen is not a desktop screen scaled down and an extension popup is
// not a small dashboard; they have different canvases, different chrome, and
// their own design languages that users already know by sight. Drawing them as
// desktop is the single clearest "this is AI output" tell.
//
// So each device carries three things: the canvas ratio it is drawn at, the
// frame it sits in, and the platform's own material rules layered on top of
// whichever art direction the founder chose. The direction still decides the
// palette and the type — that is what keeps a product's web app and its iOS app
// looking like the same company — and the platform decides the material.
// ────────────────────────────────────────────────────────────────────────────

import type { ScreenDevice } from "./types"

export interface DeviceSpec {
  id: ScreenDevice
  /** Canvas, "WIDTHxHEIGHT". Portrait for phones and popups: a phone screen
   *  drawn on a landscape canvas is mostly empty ground. */
  size: string
  /** The SCENE sentence — what is being photographed and how. */
  frame: string
  /** The platform's material rules, appended to the art direction's spec. Empty
   *  for plain desktop, where the direction is the whole story. */
  platformStyle: string
  /** Shown in the review list so a founder can see at a glance that their iOS
   *  screens are actually being drawn as iOS screens. */
  label: string
}

const FLAT_SCREENSHOT =
  "no laptop or phone mockup, no desk, no hands, no perspective tilt, no drop shadow around the frame, " +
  "no photographic background."

/**
 * Apple's Liquid Glass, stated as drawing instructions rather than as a mood.
 *
 * The founder asked for this by name, for every Apple platform (2026-10-03):
 * it is the current system language, so an Apple concept drawn in flat
 * Material, in generic dark-mode SaaS or in a web trend reads as dated or
 * wrong on sight. Everything here is a concrete, checkable instruction — a
 * model given "make it feel like Apple" returns a blurred purple gradient.
 *
 * The core is shared by every Apple device; each device adds its own chrome.
 * The FORBIDDEN line exists because "glass" pulls image models towards web
 * glassmorphism (frosted cards over colour blobs) — glass in the content
 * layer, which is exactly what Apple's guidance rules out.
 */
const LIQUID_GLASS_CORE = [
  "Controls do not sit in flat opaque bars. They float in a distinct translucent glass layer above the content: the content behind them stays visible, blurred and slightly refracted, and colour from the content bleeds faintly through the glass.",
  "Every glass element carries a bright 1px specular highlight along its top and upper-left edge where light catches it, and a soft, wide, very low-opacity shadow beneath it. That edge highlight is what makes it read as glass rather than as a blurred rectangle.",
  "Only the functional layer is glass — bars, sidebars, toolbars, sheets and floating buttons. The content itself (lists, cards, tables, charts, text) sits on plain solid surfaces underneath and is never glass.",
  "Corner radii are concentric: a control inside a container has a radius smaller than its container's by exactly the padding between them, so the curves stay parallel. Buttons and floating bars are full capsules.",
  "Icons are SF Symbols — simple, even-weight line glyphs. Text over glass uses vibrancy — it picks up a little of the colour behind it rather than being pure flat white or black — while staying clearly legible.",
  "Depth comes from blur, translucency and that specular edge only.",
  "FORBIDDEN on this platform, whatever the STYLE section says: neumorphism (soft extruded or inset-shadow surfaces), claymorphism, skeuomorphic textures and bevels, frosted-glass content cards over colourful gradient blobs (web glassmorphism), Material Design elements (a floating action button, a Material bottom navigation bar, Roboto), flat opaque full-width bars, neon glow, stacked drop-shadow cards.",
].join(" ")

const LIQUID_GLASS_IOS = [
  "PLATFORM — This is iOS on iPhone, rendered in Apple's Liquid Glass material.",
  LIQUID_GLASS_CORE,
  "The navigation bar at the top and the tab bar at the bottom are floating capsules of this glass, inset from the screen edges with the content scrolling visibly underneath them, not full-width opaque bands. Cards are 20–26px.",
  "Type is SF Pro: a 34pt bold large title aligned left under the status bar, 17pt body, 15pt secondary, 13pt captions, with tight optical tracking on the large title.",
  "The screen includes a real iOS status bar at the top (time on the left, cellular, wi-fi and battery icons on the right) and a thin home indicator bar centred at the very bottom. No browser chrome anywhere.",
].join(" ")

const LIQUID_GLASS_IPAD = [
  "PLATFORM — This is iPadOS, rendered in Apple's Liquid Glass material.",
  LIQUID_GLASS_CORE,
  "Navigation is a glass sidebar floating inset from the left edge of the screen with rounded corners, the content extending softly beneath it; its rows are an SF Symbol and a label, the selected row tinted with the accent. Screen actions sit top right as grouped glass capsule buttons in the toolbar.",
  "Type is SF Pro: a 34pt bold large title over the content, 17pt body, 15pt secondary, 13pt captions. Touch targets are at least 44pt.",
  "A thin iPadOS status bar runs across the top (time on the left, wi-fi and battery on the right) and a home indicator sits centred at the bottom. No browser chrome anywhere.",
].join(" ")

const LIQUID_GLASS_MAC = [
  "PLATFORM — This is a macOS app window, rendered in Apple's Liquid Glass material.",
  LIQUID_GLASS_CORE,
  "The window has generously rounded corners. A glass sidebar floats inset from the window's left edge with its own rounded corners, the three traffic-light window buttons (red, yellow, green) at its top left; its rows are a small SF Symbol and a 13pt label, the selected row highlighted in the accent tint, with small grey section headers in title case.",
  "Across the top of the content runs a unified toolbar with no opaque band: the window title on the left, and on the right grouped glass capsule controls and a rounded search field.",
  "Type is SF Pro at Mac sizes: 13pt body, 11pt captions, 15–17pt bold for the content title. Controls are compact, sized for a pointer.",
].join(" ")

const LIQUID_GLASS_WATCH = [
  "PLATFORM — This is watchOS on Apple Watch, rendered in Apple's Liquid Glass material.",
  LIQUID_GLASS_CORE,
  "The display has rounded corners and a true black background; content runs full-bleed. The time sits top right; the screen title top left in the accent tint.",
  "Type is SF Compact, large and bold for glanceability: one big value or two to three short rows, nothing smaller than 15pt. Actions are round or capsule glass buttons in the bottom corners.",
].join(" ")

const LIQUID_GLASS_VISION = [
  "PLATFORM — This is visionOS on Apple Vision Pro.",
  LIQUID_GLASS_CORE,
  "The app is one window of the system glass material — light, translucent, with soft specular edges — floating in front of a softly out-of-focus, muted living room. There is no dark mode: the glass takes its tone from the room.",
  "Navigation is a tab bar ornament: a vertical glass capsule of SF Symbols floating just outside the window's left edge. A toolbar ornament floats centred just below the window's bottom edge, and a small window-grabber pill sits beneath that.",
  "Type is SF Pro, white with vibrancy, larger than on a Mac: 17pt body, 29pt bold title.",
].join(" ")

const LIQUID_GLASS_TV = [
  "PLATFORM — This is tvOS on Apple TV, rendered in Apple's Liquid Glass material.",
  LIQUID_GLASS_CORE,
  "A glass tab bar of text tabs floats centred at the top of the screen. The content is large rows of wide cards; exactly one card has focus — it is enlarged, lifted with a soft shadow and carries a glass specular highlight — and nothing else does.",
  "Type is SF Pro at living-room sizes, readable from across the room: 29pt body, 48pt bold title. There is no pointer and no cursor.",
].join(" ")

const MATERIAL_3 = [
  "PLATFORM — This is Android, rendered in Material 3 Expressive.",
  "Surfaces are tonal: each elevation level is a different tint of the ground colour rather than a shadow. Cards are 20–28px radius with no border and no drop shadow.",
  "A bottom navigation bar with 3–5 destinations, each an icon above a 12sp label, with the active destination's icon sitting inside a filled pill-shaped indicator.",
  "The primary action is a floating action button — a 56px rounded square with a 28px radius — in the bottom right, above the navigation bar.",
  "Type is Roboto: 28sp headline, 16sp body, 14sp label, 12sp caption.",
  "The screen includes an Android status bar at the top (time left, network and battery right) and no browser chrome.",
].join(" ")

const EXTENSION_POPUP = [
  "PLATFORM — This is a browser extension popup, not an application page.",
  "The popup is a single floating panel roughly 400px wide by 560px tall with a 12px corner radius and a real drop shadow, anchored just below the browser's toolbar near the top right, with a small pointer notch aimed at its toolbar icon.",
  "Behind and around it, the browser window and the webpage underneath are visible but dimmed and softly out of focus, so the popup clearly reads as floating over a page.",
  "Inside the popup: a compact 44px header holding the product wordmark and a small settings gear, then the content, then one full-width primary button pinned to the bottom. There is no sidebar, no page title bar, and no more than one primary action.",
  "Type is compact — 13px body, 11px labels — and every control is at least 32px tall so it stays usable at this size.",
].join(" ")

const EXTENSION_SIDEPANEL = [
  "PLATFORM — This is a browser extension side panel docked to the right edge of the browser window.",
  "The panel is about 400px wide and runs the full height of the viewport, with a 1px left border separating it from the page. To its left, a real webpage is visible and in focus — the panel works alongside the page, it does not cover it.",
  "The panel has its own compact header with the product name and a close control, a single scrolling content column, and a primary action pinned to its bottom edge.",
  "Above everything sits the browser's own chrome: a tab strip and an address bar, drawn plainly and neutrally.",
].join(" ")

export const DEVICES: Record<ScreenDevice, DeviceSpec> = {
  desktop: {
    id: "desktop",
    label: "Desktop",
    size: "1536x1024",
    frame:
      `Render it as a flat, straight-on screenshot of the application window filling the entire canvas — ${FLAT_SCREENSHOT} ` +
      "No browser address bar, no operating system dock or menu bar.",
    platformStyle: "",
  },
  tablet: {
    id: "tablet",
    label: "Tablet",
    size: "1536x1024",
    frame:
      `Render it as a flat, straight-on screenshot of a tablet screen in landscape filling the entire canvas — ${FLAT_SCREENSHOT} ` +
      "Touch targets are at least 44px tall and controls are spaced for fingers rather than a cursor.",
    platformStyle: "",
  },
  "mobile-ios": {
    id: "mobile-ios",
    label: "iPhone",
    size: "1024x1536",
    frame:
      `Render it as a flat, straight-on screenshot of an iPhone screen in portrait filling the entire canvas — ${FLAT_SCREENSHOT} ` +
      "The screen content goes edge to edge; do not draw the phone's body, bezel or buttons.",
    platformStyle: LIQUID_GLASS_IOS,
  },
  ipad: {
    id: "ipad",
    label: "iPad",
    size: "1536x1024",
    frame:
      `Render it as a flat, straight-on screenshot of an iPad screen in landscape filling the entire canvas — ${FLAT_SCREENSHOT} ` +
      "The screen content goes edge to edge; do not draw the tablet's body or bezel.",
    platformStyle: LIQUID_GLASS_IPAD,
  },
  mac: {
    id: "mac",
    label: "Mac",
    size: "1536x1024",
    frame:
      `Render it as a flat, straight-on screenshot of one macOS app window filling the entire canvas — ${FLAT_SCREENSHOT} ` +
      "No desktop wallpaper around it, no Dock, no menu bar.",
    platformStyle: LIQUID_GLASS_MAC,
  },
  "apple-watch": {
    id: "apple-watch",
    label: "Apple Watch",
    size: "1024x1024",
    frame:
      `Render it as a flat, straight-on screenshot of an Apple Watch display, its rounded screen centred and filling the canvas height on black — ${FLAT_SCREENSHOT} ` +
      "Do not draw the watch case, crown or strap.",
    platformStyle: LIQUID_GLASS_WATCH,
  },
  "vision-pro": {
    id: "vision-pro",
    label: "Vision Pro",
    size: "1536x1024",
    frame:
      "Render it straight on: one visionOS app window filling most of the canvas, floating in a softly blurred, muted room — " +
      "the room is part of the platform, not a mockup. No headset, no hands, no people, no perspective tilt.",
    platformStyle: LIQUID_GLASS_VISION,
  },
  "apple-tv": {
    id: "apple-tv",
    label: "Apple TV",
    size: "1536x1024",
    frame:
      `Render it as a flat, straight-on screenshot of a television screen filling the entire canvas — ${FLAT_SCREENSHOT} ` +
      "Do not draw the TV set, the remote or the room.",
    platformStyle: LIQUID_GLASS_TV,
  },
  "mobile-android": {
    id: "mobile-android",
    label: "Android",
    size: "1024x1536",
    frame:
      `Render it as a flat, straight-on screenshot of an Android phone screen in portrait filling the entire canvas — ${FLAT_SCREENSHOT} ` +
      "The screen content goes edge to edge; do not draw the phone's body, bezel or buttons.",
    platformStyle: MATERIAL_3,
  },
  "extension-popup": {
    id: "extension-popup",
    label: "Extension popup",
    size: "1024x1536",
    frame:
      "Render the browser window straight on, filling the canvas, with the extension popup floating over it. " +
      "No desk, no hands, no perspective tilt, no photographic background.",
    platformStyle: EXTENSION_POPUP,
  },
  "extension-sidepanel": {
    id: "extension-sidepanel",
    label: "Extension side panel",
    size: "1536x1024",
    frame:
      "Render the browser window straight on, filling the canvas, with the side panel docked at its right edge. " +
      "No desk, no hands, no perspective tilt, no photographic background.",
    platformStyle: EXTENSION_SIDEPANEL,
  },
}

const APPLE_DEVICES = new Set<ScreenDevice>(["mobile-ios", "ipad", "mac", "apple-watch", "vision-pro", "apple-tv"])

/** Devices drawn in Liquid Glass — the art direction gives them colour only. */
export function isAppleDevice(device: ScreenDevice | undefined): boolean {
  return APPLE_DEVICES.has(device as ScreenDevice)
}

export function deviceSpec(device: ScreenDevice | undefined): DeviceSpec {
  return DEVICES[device as ScreenDevice] ?? DEVICES.desktop
}

/** Devices whose canvas is portrait. The gallery needs to know so a phone
 *  screen is not stretched into a 3:2 card. */
export function isPortrait(device: ScreenDevice | undefined): boolean {
  const [w, h] = deviceSpec(device).size.split("x").map(Number)
  return h > w
}
