/**
 * Purposeful scroll-drawn monoline illustration backdrop (`AmbientBackdrop`).
 * Replaces abstract glowing lines with four meaningful HealthyKhai icons sketched
 * live in crisp editorial ink as you scroll through the page:
 *   1. Homemade bowl with gentle steam (top-left)
 *   2. Fresh botanical leaf with center vein (upper-right)
 *   3. Minimal dumbbell for fitness & Ojon goals (lower-left)
 *   4. Warm Dhaka cha cup & saucer (bottom-right)
 *
 * Uses Framer Motion `useScroll` + `useSpring` + `useTransform` driving `pathLength`
 * directly on clean monoline SVG paths (zero blur filters, zero neon glow, zero JS loops).
 * Sits fixed at `z-0` with `pointer-events-none`; page content sits above in `relative z-10`.
 */
"use client";

import { m, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";

// 1. Homemade Bowl + Steam (top-left margin)
const BOWL_BODY =
  "M 52 178 C 52 246, 178 246, 178 178 Z";
const BOWL_RIM =
  "M 46 178 Q 115 162, 184 178";
const BOWL_BASE =
  "M 92 232 L 88 244 L 142 244 L 138 232";
const BOWL_STEAM_1 =
  "M 95 154 C 89 138, 102 128, 96 112";
const BOWL_STEAM_2 =
  "M 118 149 C 112 132, 126 121, 119 104";
const BOWL_STEAM_3 =
  "M 140 155 C 134 140, 146 130, 140 116";

// 2. Botanical Leaf (upper-right margin)
const LEAF_OUTLINE =
  "M 1298 310 C 1272 222, 1348 158, 1412 146 C 1412 220, 1378 296, 1298 310 Z";
const LEAF_VEIN =
  "M 1282 326 Q 1344 246, 1396 168 M 1336 250 L 1368 246 M 1356 218 L 1384 214 M 1326 266 L 1318 234";

// 3. Minimal Dumbbell (lower-left margin)
const DUMBBELL_PATH =
  "M 56 618 L 182 618 M 74 590 L 74 646 M 60 598 L 60 638 M 164 590 L 164 646 M 178 598 L 178 638";
const DUMBBELL_PLATES =
  "M 70 590 H 78 V 646 H 70 Z M 160 590 H 168 V 646 H 160 Z";

// 4. Warm Dhaka Cha Cup + Saucer (bottom-right margin)
const CUP_BODY =
  "M 1268 656 L 1276 720 C 1278 732, 1346 732, 1348 720 L 1356 656 Z";
const CUP_HANDLE =
  "M 1354 670 C 1382 670, 1382 706, 1350 706";
const CUP_SAUCER =
  "M 1254 734 Q 1312 746, 1370 734";
const CUP_STEAM =
  "M 1298 640 C 1292 624, 1306 614, 1300 598 M 1324 640 C 1318 626, 1331 616, 1325 602";

export function AmbientBackdrop() {
  const prefersReducedMotion = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, {
    stiffness: 110,
    damping: 26,
    mass: 0.45,
  });

  // Staggered scroll drawing so each icon sketches itself purposefully as you move down
  const bowlLength = useTransform(progress, [0, 0.28], [0.28, 1]);
  const leafLength = useTransform(progress, [0.08, 0.48], [0.2, 1]);
  const dumbbellLength = useTransform(progress, [0.28, 0.72], [0.15, 1]);
  const cupLength = useTransform(progress, [0.48, 0.96], [0.15, 1]);

  // Subtle vertical drift that feels grounded (no dizzy floating)
  const leftParallax = useTransform(progress, [0, 1], [0, -28]);
  const rightParallax = useTransform(progress, [0, 1], [0, -40]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      {/* 1. Sunlit directional color wash (calm readable center) */}
      <div className="hk-backdrop-wash absolute inset-0" />

      {/* 2. Fine print/editorial drafting dot matrix */}
      <div className="hk-backdrop-grid absolute inset-0" />

      {/* 3. Scroll-drawn HealthyKhai monoline sketchbook icons */}
      <svg
        className="absolute inset-0 h-full w-full"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {/* Subtle left/right vertical drafting guide rails */}
        <line
          x1="216"
          y1="0"
          x2="216"
          y2="900"
          className="hk-contour-ink"
          strokeWidth="0.75"
          strokeDasharray="3 11"
        />
        <line
          x1="1224"
          y1="0"
          x2="1224"
          y2="900"
          className="hk-contour-ink"
          strokeWidth="0.75"
          strokeDasharray="3 11"
        />

        {/* === 1. Homemade Bowl (top-left) === */}
        <m.g style={{ y: prefersReducedMotion ? 0 : leftParallax }} className="hk-sketch-group">
          <circle cx="115" cy="186" r="98" className="hk-contour-emerald-soft" strokeWidth="0.85" strokeDasharray="4 8" />
          {/* Ghost guide line */}
          <g className="hk-sketch-ghost" strokeWidth="1.2">
            <path d={BOWL_BODY} />
            <path d={BOWL_RIM} />
            <path d={BOWL_BASE} />
            <path d={BOWL_STEAM_1} />
            <path d={BOWL_STEAM_2} />
            <path d={BOWL_STEAM_3} />
          </g>
          {/* Active scroll-drawn ink */}
          <g className="hk-sketch-emerald" strokeWidth="1.9">
            <m.path d={BOWL_BODY} style={{ pathLength: prefersReducedMotion ? 1 : bowlLength }} />
            <m.path d={BOWL_RIM} style={{ pathLength: prefersReducedMotion ? 1 : bowlLength }} />
            <m.path d={BOWL_BASE} style={{ pathLength: prefersReducedMotion ? 1 : bowlLength }} />
          </g>
          <g className="hk-sketch-terracotta" strokeWidth="1.5">
            <m.path d={BOWL_STEAM_1} style={{ pathLength: prefersReducedMotion ? 1 : bowlLength }} />
            <m.path d={BOWL_STEAM_2} style={{ pathLength: prefersReducedMotion ? 1 : bowlLength }} />
            <m.path d={BOWL_STEAM_3} style={{ pathLength: prefersReducedMotion ? 1 : bowlLength }} />
          </g>
        </m.g>

        {/* === 2. Botanical Leaf (upper-right) === */}
        <m.g style={{ y: prefersReducedMotion ? 0 : rightParallax }} className="hk-sketch-group">
          <circle cx="1348" cy="236" r="102" className="hk-contour-emerald-soft" strokeWidth="0.85" strokeDasharray="4 8" />
          <g className="hk-sketch-ghost" strokeWidth="1.2">
            <path d={LEAF_OUTLINE} />
            <path d={LEAF_VEIN} />
          </g>
          <g className="hk-sketch-emerald" strokeWidth="1.9">
            <m.path d={LEAF_OUTLINE} style={{ pathLength: prefersReducedMotion ? 1 : leafLength }} />
            <m.path d={LEAF_VEIN} style={{ pathLength: prefersReducedMotion ? 1 : leafLength }} />
          </g>
        </m.g>

        {/* === 3. Minimal Dumbbell (lower-left) === */}
        <m.g style={{ y: prefersReducedMotion ? 0 : leftParallax }} className="hk-sketch-group">
          <circle cx="119" cy="618" r="94" className="hk-contour-terracotta-soft" strokeWidth="0.85" strokeDasharray="4 8" />
          <g className="hk-sketch-ghost" strokeWidth="1.2">
            <path d={DUMBBELL_PATH} />
            <path d={DUMBBELL_PLATES} />
          </g>
          <g className="hk-sketch-emerald" strokeWidth="2">
            <m.path d={DUMBBELL_PATH} style={{ pathLength: prefersReducedMotion ? 1 : dumbbellLength }} />
          </g>
          <g className="hk-sketch-terracotta" strokeWidth="1.6">
            <m.path d={DUMBBELL_PLATES} style={{ pathLength: prefersReducedMotion ? 1 : dumbbellLength }} />
          </g>
        </m.g>

        {/* === 4. Warm Dhaka Cha Cup (bottom-right) === */}
        <m.g style={{ y: prefersReducedMotion ? 0 : rightParallax }} className="hk-sketch-group">
          <circle cx="1312" cy="686" r="96" className="hk-contour-terracotta-soft" strokeWidth="0.85" strokeDasharray="4 8" />
          <g className="hk-sketch-ghost" strokeWidth="1.2">
            <path d={CUP_BODY} />
            <path d={CUP_HANDLE} />
            <path d={CUP_SAUCER} />
            <path d={CUP_STEAM} />
          </g>
          <g className="hk-sketch-terracotta" strokeWidth="1.85">
            <m.path d={CUP_BODY} style={{ pathLength: prefersReducedMotion ? 1 : cupLength }} />
            <m.path d={CUP_HANDLE} style={{ pathLength: prefersReducedMotion ? 1 : cupLength }} />
            <m.path d={CUP_SAUCER} style={{ pathLength: prefersReducedMotion ? 1 : cupLength }} />
          </g>
          <g className="hk-sketch-emerald" strokeWidth="1.5">
            <m.path d={CUP_STEAM} style={{ pathLength: prefersReducedMotion ? 1 : cupLength }} />
          </g>
        </m.g>

        {/* Quiet corner drafting crosshair ticks */}
        <g className="hk-contour-tick" strokeWidth="1">
          <path d="M210 420 h12 M216 414 v12" />
          <path d="M1218 468 h12 M1224 462 v12" />
        </g>
      </svg>

      {/* 4. Soft vertical framing vignette */}
      <div className="hk-backdrop-vignette absolute inset-0" />
    </div>
  );
}
