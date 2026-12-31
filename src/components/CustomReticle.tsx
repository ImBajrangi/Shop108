import { useEffect, useRef } from 'react';

interface CustomReticleProps {
  dragging: boolean;
}

/**
 * Exact Studio Loum + crosshair reticle cursor (`mix-blend-exclusion`),
 * tracks fine desktop pointers, scales 1.75x when dragging, and reveals
 * uppercase label from any hovered element with `[data-cursor-label]`.
 */
export function CustomReticle({ dragging }: CustomReticleProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const labelRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const isFine = window.matchMedia('(pointer: fine)').matches;
    if (!isFine) return;
    document.documentElement.classList.add('has-reticle');

    const el = ref.current;
    const labelEl = labelRef.current;
    if (el) {
      el.style.transform = `translate3d(${window.innerWidth / 2}px, ${window.innerHeight / 2}px, 0)`;
    }

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || !el) return;
      el.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
      el.style.opacity = '1';
    };

    const onLeave = () => {
      if (el) el.style.opacity = '0';
    };

    const onOver = (e: PointerEvent) => {
      if (!el || !labelEl) return;
      const target = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-cursor-label]');
      if (target) {
        labelEl.textContent = target.dataset.cursorLabel ?? '';
        el.setAttribute('data-active', 'true');
      } else {
        el.removeAttribute('data-active');
      }
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('mouseleave', onLeave);
    document.addEventListener('pointerover', onOver, { passive: true });

    return () => {
      document.documentElement.classList.remove('has-reticle');
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('mouseleave', onLeave);
      document.removeEventListener('pointerover', onOver);
    };
  }, []);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      data-dragging={dragging ? 'true' : 'false'}
      className="loum-reticle no-print mix-blend-exclusion"
    >
      <div className="loum-reticle-shape" />
      <span ref={labelRef} className="loum-reticle-label" />
    </div>
  );
}
