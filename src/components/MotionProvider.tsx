/**
 * Client-side Framer Motion root wrapper enforcing LazyMotion (domAnimation, strict)
 * and OS reduced-motion accessibility.
 * Implements bundle & accessibility rules from docs/01-BRANDING-DESIGN.md (§5.1) and docs/03-TRD.md (§5.2).
 */
"use client";

import { LazyMotion, MotionConfig, domAnimation } from "framer-motion";
import type { ReactNode } from "react";

interface MotionProviderProps {
  children: ReactNode;
}

export function MotionProvider({ children }: MotionProviderProps) {
  return (
    // strict mode enforces `m` imports instead of full `motion` to keep initial JS < 150KB gzipped on Dhaka 4G.
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}
