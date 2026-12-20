/**
 * Ultra-lightweight ambient background layer (`AmbientBackdrop`).
 * Combines a whisper-soft botanical brand gradient aura with slowly drifting
 * CSS-only herb petals (`transform` + `opacity`, zero JS loop, reduced-motion safe).
 */
export function AmbientBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
    >
      {/* Subtle brand color ambient wash */}
      <div className="hk-ambient-aura absolute inset-0" />

      {/* 10 gentle drifting botanical leaf motes (pure CSS keyframes) */}
      <div className="hk-leaf-field absolute inset-0">
        <span className="hk-leaf hk-leaf-1" />
        <span className="hk-leaf hk-leaf-2" />
        <span className="hk-leaf hk-leaf-3" />
        <span className="hk-leaf hk-leaf-4" />
        <span className="hk-leaf hk-leaf-5" />
        <span className="hk-leaf hk-leaf-6" />
        <span className="hk-leaf hk-leaf-7" />
        <span className="hk-leaf hk-leaf-8" />
        <span className="hk-leaf hk-leaf-9" />
        <span className="hk-leaf hk-leaf-10" />
      </div>
    </div>
  );
}
