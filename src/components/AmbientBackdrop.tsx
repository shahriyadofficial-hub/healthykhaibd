/**
 * Purposeful scroll-drawn monoline illustration backdrop (`AmbientBackdrop`).
 * Separate responsive compositions so icons stay cleanly visible on BOTH phones
 * (`viewBox="0 0 390 844"`) and desktop (`viewBox="0 0 1440 900"`), sitting along
 * outer edges/corners with soft, theme-specific transparency so they never collide
 * with or obscure foreground text and food cards:
 *   1. Homemade bowl with gentle steam
 *   2. Fresh botanical leaf with center vein
 *   3. Minimal dumbbell for fitness & Ojon goals
 *   4. Warm Dhaka cha cup & saucer
 */
"use client";

import { m, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";

// === Desktop Paths (1440 x 900 outer margins) ===
const BOWL_BODY = "M 52 178 C 52 246, 178 246, 178 178 Z";
const BOWL_RIM = "M 46 178 Q 115 162, 184 178";
const BOWL_BASE = "M 92 232 L 88 244 L 142 244 L 138 232";
const BOWL_STEAM_1 = "M 95 154 C 89 138, 102 128, 96 112";
const BOWL_STEAM_2 = "M 118 149 C 112 132, 126 121, 119 104";
const BOWL_STEAM_3 = "M 140 155 C 134 140, 146 130, 140 116";

const LEAF_OUTLINE = "M 1298 310 C 1272 222, 1348 158, 1412 146 C 1412 220, 1378 296, 1298 310 Z";
const LEAF_VEIN = "M 1282 326 Q 1344 246, 1396 168 M 1336 250 L 1368 246 M 1356 218 L 1384 214 M 1326 266 L 1318 234";

const DUMBBELL_PATH = "M 56 618 L 182 618 M 74 590 L 74 646 M 60 598 L 60 638 M 164 590 L 164 646 M 178 598 L 178 638";
const DUMBBELL_PLATES = "M 70 590 H 78 V 646 H 70 Z M 160 590 H 168 V 646 H 160 Z";

const CUP_BODY = "M 1268 656 L 1276 720 C 1278 732, 1346 732, 1348 720 L 1356 656 Z";
const CUP_HANDLE = "M 1354 670 C 1382 670, 1382 706, 1350 706";
const CUP_SAUCER = "M 1254 734 Q 1312 746, 1370 734";
const CUP_STEAM = "M 1298 640 C 1292 624, 1306 614, 1300 598 M 1324 640 C 1318 626, 1331 616, 1325 602";

// === Mobile Portrait Paths (390 x 844 corners & edges — zero cropping!) ===
const M_BOWL = "M 296 108 C 296 146, 368 146, 368 108 Z M 292 108 Q 332 99, 372 108 M 320 94 C 316 84, 324 78, 320 68 M 340 92 C 336 82, 344 76, 340 66";
const M_LEAF = "M 24 388 C 12 342, 52 308, 88 302 C 88 340, 70 380, 24 388 Z M 16 398 Q 50 356, 80 314";
const M_DUMBBELL = "M 298 548 L 368 548 M 308 532 L 308 564 M 300 537 L 300 559 M 358 532 L 358 564 M 366 537 L 366 559";
const M_CUP = "M 26 704 L 31 740 C 32 748, 72 748, 73 740 L 78 704 Z M 76 712 C 92 712, 92 732, 74 732 M 18 750 Q 52 758, 86 750 M 44 694 C 40 684, 48 678, 44 668 M 59 694 C 55 685, 63 679, 59 670";

export function AmbientBackdrop() {
  const prefersReducedMotion = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, {
    stiffness: 110,
    damping: 26,
    mass: 0.45,
  });

  const bowlLength = useTransform(progress, [0, 0.3], [0.35, 1]);
  const leafLength = useTransform(progress, [0.05, 0.5], [0.28, 1]);
  const dumbbellLength = useTransform(progress, [0.22, 0.72], [0.22, 1]);
  const cupLength = useTransform(progress, [0.42, 0.96], [0.22, 1]);

  const leftParallax = useTransform(progress, [0, 1], [0, -24]);
  const rightParallax = useTransform(progress, [0, 1], [0, -34]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      {/* 1. Theme-specific translucent sunlit / night-garden wash */}
      <div className="hk-backdrop-wash absolute inset-0" />

      {/* 2. Subtle drafting dot matrix */}
      <div className="hk-backdrop-grid absolute inset-0" />

      {/* 3A. MOBILE PORTRAIT SVG (390x844) — all 4 icons stay visible in corners */}
      <svg
        className="absolute inset-0 h-full w-full opacity-75 md:hidden"
        viewBox="0 0 390 844"
        preserveAspectRatio="xMidYMid meet"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {/* Top-right: Homemade Bowl */}
        <m.g style={{ y: prefersReducedMotion ? 0 : rightParallax }} className="hk-sketch-group">
          <circle cx="332" cy="112" r="52" className="hk-contour-emerald-soft" strokeWidth="0.8" strokeDasharray="3 6" />
          <path d={M_BOWL} className="hk-sketch-ghost" strokeWidth="1" />
          <m.path
            d={M_BOWL}
            className="hk-sketch-emerald-mobile"
            strokeWidth="1.5"
            style={{ pathLength: prefersReducedMotion ? 1 : bowlLength }}
          />
        </m.g>

        {/* Mid-left: Botanical Leaf */}
        <m.g style={{ y: prefersReducedMotion ? 0 : leftParallax }} className="hk-sketch-group">
          <circle cx="52" cy="348" r="50" className="hk-contour-emerald-soft" strokeWidth="0.8" strokeDasharray="3 6" />
          <path d={M_LEAF} className="hk-sketch-ghost" strokeWidth="1" />
          <m.path
            d={M_LEAF}
            className="hk-sketch-emerald-mobile"
            strokeWidth="1.5"
            style={{ pathLength: prefersReducedMotion ? 1 : leafLength }}
          />
        </m.g>

        {/* Lower-right: Minimal Dumbbell */}
        <m.g style={{ y: prefersReducedMotion ? 0 : rightParallax }} className="hk-sketch-group">
          <circle cx="333" cy="548" r="48" className="hk-contour-terracotta-soft" strokeWidth="0.8" strokeDasharray="3 6" />
          <path d={M_DUMBBELL} className="hk-sketch-ghost" strokeWidth="1" />
          <m.path
            d={M_DUMBBELL}
            className="hk-sketch-terracotta-mobile"
            strokeWidth="1.6"
            style={{ pathLength: prefersReducedMotion ? 1 : dumbbellLength }}
          />
        </m.g>

        {/* Bottom-left: Warm Dhaka Cha Cup */}
        <m.g style={{ y: prefersReducedMotion ? 0 : leftParallax }} className="hk-sketch-group">
          <circle cx="52" cy="718" r="48" className="hk-contour-terracotta-soft" strokeWidth="0.8" strokeDasharray="3 6" />
          <path d={M_CUP} className="hk-sketch-ghost" strokeWidth="1" />
          <m.path
            d={M_CUP}
            className="hk-sketch-terracotta-mobile"
            strokeWidth="1.5"
            style={{ pathLength: prefersReducedMotion ? 1 : cupLength }}
          />
        </m.g>
      </svg>

      {/* 3B. DESKTOP SVG (1440x900) — outer margin sketchbook framing */}
      <svg
        className="hidden h-full w-full md:block"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <line x1="216" y1="0" x2="216" y2="900" className="hk-contour-ink" strokeWidth="0.75" strokeDasharray="3 11" />
        <line x1="1224" y1="0" x2="1224" y2="900" className="hk-contour-ink" strokeWidth="0.75" strokeDasharray="3 11" />

        {/* 1. Homemade Bowl (top-left) */}
        <m.g style={{ y: prefersReducedMotion ? 0 : leftParallax }} className="hk-sketch-group">
          <circle cx="115" cy="186" r="98" className="hk-contour-emerald-soft" strokeWidth="0.85" strokeDasharray="4 8" />
          <g className="hk-sketch-ghost" strokeWidth="1.1">
            <path d={BOWL_BODY} />
            <path d={BOWL_RIM} />
            <path d={BOWL_BASE} />
            <path d={BOWL_STEAM_1} />
            <path d={BOWL_STEAM_2} />
            <path d={BOWL_STEAM_3} />
          </g>
          <g className="hk-sketch-emerald" strokeWidth="1.7">
            <m.path d={BOWL_BODY} style={{ pathLength: prefersReducedMotion ? 1 : bowlLength }} />
            <m.path d={BOWL_RIM} style={{ pathLength: prefersReducedMotion ? 1 : bowlLength }} />
            <m.path d={BOWL_BASE} style={{ pathLength: prefersReducedMotion ? 1 : bowlLength }} />
          </g>
          <g className="hk-sketch-terracotta" strokeWidth="1.4">
            <m.path d={BOWL_STEAM_1} style={{ pathLength: prefersReducedMotion ? 1 : bowlLength }} />
            <m.path d={BOWL_STEAM_2} style={{ pathLength: prefersReducedMotion ? 1 : bowlLength }} />
            <m.path d={BOWL_STEAM_3} style={{ pathLength: prefersReducedMotion ? 1 : bowlLength }} />
          </g>
        </m.g>

        {/* 2. Botanical Leaf (upper-right) */}
        <m.g style={{ y: prefersReducedMotion ? 0 : rightParallax }} className="hk-sketch-group">
          <circle cx="1348" cy="236" r="102" className="hk-contour-emerald-soft" strokeWidth="0.85" strokeDasharray="4 8" />
          <g className="hk-sketch-ghost" strokeWidth="1.1">
            <path d={LEAF_OUTLINE} />
            <path d={LEAF_VEIN} />
          </g>
          <g className="hk-sketch-emerald" strokeWidth="1.7">
            <m.path d={LEAF_OUTLINE} style={{ pathLength: prefersReducedMotion ? 1 : leafLength }} />
            <m.path d={LEAF_VEIN} style={{ pathLength: prefersReducedMotion ? 1 : leafLength }} />
          </g>
        </m.g>

        {/* 3. Minimal Dumbbell (lower-left) */}
        <m.g style={{ y: prefersReducedMotion ? 0 : leftParallax }} className="hk-sketch-group">
          <circle cx="119" cy="618" r="94" className="hk-contour-terracotta-soft" strokeWidth="0.85" strokeDasharray="4 8" />
          <g className="hk-sketch-ghost" strokeWidth="1.1">
            <path d={DUMBBELL_PATH} />
            <path d={DUMBBELL_PLATES} />
          </g>
          <g className="hk-sketch-emerald" strokeWidth="1.8">
            <m.path d={DUMBBELL_PATH} style={{ pathLength: prefersReducedMotion ? 1 : dumbbellLength }} />
          </g>
          <g className="hk-sketch-terracotta" strokeWidth="1.45">
            <m.path d={DUMBBELL_PLATES} style={{ pathLength: prefersReducedMotion ? 1 : dumbbellLength }} />
          </g>
        </m.g>

        {/* 4. Warm Cha Cup (bottom-right) */}
        <m.g style={{ y: prefersReducedMotion ? 0 : rightParallax }} className="hk-sketch-group">
          <circle cx="1312" cy="686" r="96" className="hk-contour-terracotta-soft" strokeWidth="0.85" strokeDasharray="4 8" />
          <g className="hk-sketch-ghost" strokeWidth="1.1">
            <path d={CUP_BODY} />
            <path d={CUP_HANDLE} />
            <path d={CUP_SAUCER} />
            <path d={CUP_STEAM} />
          </g>
          <g className="hk-sketch-terracotta" strokeWidth="1.65">
            <m.path d={CUP_BODY} style={{ pathLength: prefersReducedMotion ? 1 : cupLength }} />
            <m.path d={CUP_HANDLE} style={{ pathLength: prefersReducedMotion ? 1 : cupLength }} />
            <m.path d={CUP_SAUCER} style={{ pathLength: prefersReducedMotion ? 1 : cupLength }} />
          </g>
          <g className="hk-sketch-emerald" strokeWidth="1.4">
            <m.path d={CUP_STEAM} style={{ pathLength: prefersReducedMotion ? 1 : cupLength }} />
          </g>
        </m.g>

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
