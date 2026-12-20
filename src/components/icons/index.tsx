/**
 * Custom cohesive SVG icon set for HealthyKhai (by Ojon).
 * Replaces generic `lucide-react` icons in app chrome and shared components with
 * uniform 1.75-stroke rounded geometry matching `NavGlyphs.tsx`.
 */
import type { SVGProps } from "react";

export interface IconProps extends SVGProps<SVGSVGElement> {
  readonly size?: number;
}

const BASE_PROPS = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  viewBox: "0 0 24 24",
  "aria-hidden": true,
};

export function BellIcon({ size = 18, className = "", ...props }: IconProps) {
  return (
    <svg width={size} height={size} className={className} {...BASE_PROPS} {...props}>
      <path d="M6.5 16.5h11l-1.2-2.2V10a4.3 4.3 0 0 0-8.6 0v4.3L6.5 16.5Z" />
      <path d="M10.2 19a1.9 1.9 0 0 0 3.6 0" />
    </svg>
  );
}

export function SunIcon({ size = 18, className = "", ...props }: IconProps) {
  return (
    <svg width={size} height={size} className={className} {...BASE_PROPS} {...props}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" />
    </svg>
  );
}

export function MoonIcon({ size = 18, className = "", ...props }: IconProps) {
  return (
    <svg width={size} height={size} className={className} {...BASE_PROPS} {...props}>
      <path d="M20 14.5A8 8 0 0 1 9.5 4a8.2 8.2 0 1 0 10.5 10.5Z" />
    </svg>
  );
}

export function PinIcon({ size = 18, className = "", ...props }: IconProps) {
  return (
    <svg width={size} height={size} className={className} {...BASE_PROPS} {...props}>
      <path d="M12 20.5s6.5-5.6 6.5-10.6a6.5 6.5 0 1 0-13 0c0 5 6.5 10.6 6.5 10.6Z" />
      <circle cx="12" cy="9.8" r="2.2" />
    </svg>
  );
}

export function ChevronDownIcon({ size = 18, className = "", ...props }: IconProps) {
  return (
    <svg width={size} height={size} className={className} {...BASE_PROPS} {...props}>
      <path d="m7 10 5 5 5-5" />
    </svg>
  );
}

export function CloseIcon({ size = 18, className = "", ...props }: IconProps) {
  return (
    <svg width={size} height={size} className={className} {...BASE_PROPS} {...props}>
      <path d="M6.5 6.5 17.5 17.5M17.5 6.5 6.5 17.5" />
    </svg>
  );
}

export function FlameIcon({ size = 18, className = "", ...props }: IconProps) {
  return (
    <svg width={size} height={size} className={className} {...BASE_PROPS} {...props}>
      <path d="M12 20c3.6 0 6-2.4 6-5.8 0-3-1.8-5.1-3.4-7.1-.3 1.8-1.4 2.8-2.2 3.1.2-2.8-1-5-3-6.2.1 2.9-1.1 4.6-2.2 6.1C6.1 11.4 6 12.8 6 14.2 6 17.6 8.4 20 12 20Z" />
    </svg>
  );
}

export function ShieldIcon({ size = 18, className = "", ...props }: IconProps) {
  return (
    <svg width={size} height={size} className={className} {...BASE_PROPS} {...props}>
      <path d="M12 3.5 5 6.2v5.3c0 4.4 2.9 7.8 7 9 4.1-1.2 7-4.6 7-9V6.2l-7-2.7Z" />
      <path d="m9.2 12 2 2 3.8-4" />
    </svg>
  );
}

export function LockIcon({ size = 18, className = "", ...props }: IconProps) {
  return (
    <svg width={size} height={size} className={className} {...BASE_PROPS} {...props}>
      <rect x="5.5" y="11" width="13" height="9" rx="2.2" />
      <path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3" />
    </svg>
  );
}

export function ArrowLeftIcon({ size = 18, className = "", ...props }: IconProps) {
  return (
    <svg width={size} height={size} className={className} {...BASE_PROPS} {...props}>
      <path d="M19 12H5.5M11 6.5 5.5 12 11 17.5" />
    </svg>
  );
}

export function BowlIcon({ size = 18, className = "", ...props }: IconProps) {
  return (
    <svg width={size} height={size} className={className} {...BASE_PROPS} {...props}>
      <path d="M4.5 11h15a7.5 7.5 0 0 1-15 0Z" />
      <path d="M8.5 19.5h7" />
      <path d="M9.5 6.8c0-1 .7-1.5.7-2.3M14.5 6.8c0-1 .7-1.5.7-2.3" />
    </svg>
  );
}
