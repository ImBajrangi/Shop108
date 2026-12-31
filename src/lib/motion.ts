export const SCRAMBLE_CHARS = 'KORA0123456789/—_';

export const mod = (n: number, p: number): number => ((n % p) + p) % p;

export const clamp = (min: number, max: number, v: number): number =>
  Math.max(min, Math.min(max, v));

export const formatLoumCoord = (n: number): string =>
  `${n < 0 ? '−' : '+'}${Math.abs(n).toFixed(2).padStart(7, '0')}`;

const activeScrambles = new WeakMap<HTMLElement, number>();

/**
 * Pure zero-dependency scrambleText decoder matching Studio Loum's
 * ScrambleTextPlugin feel (`chars: "KORA0123456789/—_"`).
 */
export function scrambleElement(
  el: HTMLElement | null,
  targetText: string,
  durationMs = 520,
  chars = SCRAMBLE_CHARS
): void {
  if (!el) return;
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    el.textContent = targetText;
    return;
  }
  const prevRaf = activeScrambles.get(el);
  if (prevRaf) window.cancelAnimationFrame(prevRaf);

  const start = performance.now();
  const len = targetText.length;

  const step = (now: number) => {
    const progress = Math.min(1, (now - start) / durationMs);
    const settledCount = Math.floor(progress * len);
    let out = '';
    for (let i = 0; i < len; i++) {
      const ch = targetText[i];
      if (ch === ' ' || ch === '\n' || i < settledCount) {
        out += ch;
      } else {
        out += chars[Math.floor(Math.random() * chars.length)];
      }
    }
    el.textContent = out;
    if (progress < 1) {
      activeScrambles.set(el, window.requestAnimationFrame(step));
    } else {
      el.textContent = targetText;
      activeScrambles.delete(el);
    }
  };

  activeScrambles.set(el, window.requestAnimationFrame(step));
}

export function scrambleOnHover(targetText: string) {
  return (e: React.PointerEvent<HTMLElement>) => {
    const label = e.currentTarget.querySelector<HTMLElement>('[data-scramble-text]') ?? e.currentTarget;
    scrambleElement(label, targetText, 480);
  };
}
