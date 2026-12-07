import type { BackdropPaint } from '../../core';

/** CSS background that previews a backdrop preset in a swatch, matching the canvas renderer. */
export function backdropCss(paint: BackdropPaint): string {
  switch (paint.type) {
    case 'solid':
      return paint.color;
    case 'linear': {
      const stops = paint.stops.map((stop) => `${stop.color} ${stop.at * 100}%`).join(', ');
      return `linear-gradient(${paint.angle}deg, ${stops})`;
    }
    case 'mesh': {
      const layers = paint.blobs.map((blob) => {
        const [r, g, b] = blob.rgb;
        return (
          `radial-gradient(circle at ${blob.x * 100}% ${blob.y * 100}%, ` +
          `rgba(${r}, ${g}, ${b}, ${blob.alpha}) 0%, rgba(${r}, ${g}, ${b}, 0) ${blob.r * 100}%)`
        );
      });
      return [...layers, paint.base].join(', ');
    }
  }
}
