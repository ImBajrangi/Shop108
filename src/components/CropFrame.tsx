import React from 'react';

interface CropFrameProps {
  children: React.ReactNode;
  alwaysOn?: boolean;
  transparentBg?: boolean;
  bottomBar?: string;
  className?: string;
  aspectClass?: string;
}

/**
 * Exact CropMarks.astro viewfinder brackets extracted from studioloum.com:
 * corner L-marks snapping inward from ±8px, centered mid-edge ticks,
 * and dimension line centered below frame.
 */
export function CropFrame({
  children,
  alwaysOn = false,
  transparentBg = false,
  bottomBar,
  className = '',
  aspectClass = 'aspect-[4/5]',
}: CropFrameProps) {
  return (
    <div className={`crop-host ${alwaysOn ? 'marks-on' : 'marks-hover'} ${className}`}>
      <div
        className={`relative w-full overflow-hidden ${transparentBg ? 'bg-transparent' : 'media-frame-ring bg-[var(--media-bg)]'} ${aspectClass}`}
      >
        {children}
      </div>

      {/* Exact corner brackets */}
      <span className="crop crop-tl" aria-hidden="true" />
      <span className="crop crop-tr" aria-hidden="true" />
      <span className="crop crop-bl" aria-hidden="true" />
      <span className="crop crop-br" aria-hidden="true" />

      {/* Exact 4 mid-edge ticks */}
      <span className="tick tick-t" aria-hidden="true" />
      <span className="tick tick-b" aria-hidden="true" />
      <span className="tick tick-l" aria-hidden="true" />
      <span className="tick tick-r" aria-hidden="true" />

      {bottomBar ? (
        <div className="dim" aria-hidden="true">
          <span>{bottomBar}</span>
        </div>
      ) : null}
    </div>
  );
}
