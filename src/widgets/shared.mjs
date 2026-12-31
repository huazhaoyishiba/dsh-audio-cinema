import * as React from 'react';
const widgetClamp = (value, min, max) => Math.max(min, Math.min(value, Math.max(min, max)));
function WidgetIcon({ name, size = 18 }) {
  const box = {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
  };
  const solid = { fill: 'currentColor', stroke: 'none' };
  switch (name) {
    case 'play': return React.createElement('svg', box, React.createElement('path', { d: 'M8 5.2v13.6L19 12 8 5.2z', ...solid }));
    case 'pause': return React.createElement('svg', box,
      React.createElement('rect', { x: 6.4, y: 5.2, width: 4, height: 13.6, rx: 1.2, ...solid }),
      React.createElement('rect', { x: 13.6, y: 5.2, width: 4, height: 13.6, rx: 1.2, ...solid }));
    case 'prev': return React.createElement('svg', box, React.createElement('path', { d: 'M6.2 6v12' }), React.createElement('path', { d: 'M18 6.4v11.2L9.4 12 18 6.4z', ...solid }));
    case 'next': return React.createElement('svg', box, React.createElement('path', { d: 'M17.8 6v12' }), React.createElement('path', { d: 'M6 6.4v11.2L14.6 12 6 6.4z', ...solid }));
    case 'rewind': return React.createElement('svg', box,
      React.createElement('path', { d: 'M11.4 6.4v11.2L4.6 12l6.8-5.6z', ...solid }),
      React.createElement('path', { d: 'M19.8 6.4v11.2L13 12l6.8-5.6z', ...solid }));
    case 'forward': return React.createElement('svg', box,
      React.createElement('path', { d: 'M4.2 6.4v11.2L11 12 4.2 6.4z', ...solid }),
      React.createElement('path', { d: 'M12.6 6.4v11.2L19.4 12l-6.8-5.6z', ...solid }));
    case 'search': return React.createElement('svg', box, React.createElement('circle', { cx: 11, cy: 11, r: 6.2 }), React.createElement('path', { d: 'M15.7 15.7 20 20' }));
    case 'collapse': return React.createElement('svg', box, React.createElement('path', { d: 'M6 9.2l6 6 6-6' }));
    case 'panel': return React.createElement('svg', box, React.createElement('rect', { x: 3.4, y: 4.6, width: 17.2, height: 14.8, rx: 2.6 }), React.createElement('path', { d: 'M10.6 9.2v5.6L15 12l-4.4-2.8z', ...solid }));
    case 'close': return React.createElement('svg', box, React.createElement('path', { d: 'M6.4 6.4l11.2 11.2M17.6 6.4 6.4 17.6' }));
    case 'lock': return React.createElement('svg', box,
      React.createElement('rect', { x: 5, y: 10.6, width: 14, height: 9.2, rx: 2.2 }),
      React.createElement('path', { d: 'M8.2 10.6V8a3.8 3.8 0 0 1 7.6 0v2.6' }));
    case 'unlock': return React.createElement('svg', box,
      React.createElement('rect', { x: 5, y: 10.6, width: 14, height: 9.2, rx: 2.2 }),
      React.createElement('path', { d: 'M8.2 10.6V8a3.8 3.8 0 0 1 7.3-1.4' }));
    case 'music': return React.createElement('svg', box, React.createElement('path', { d: 'M9.4 17.6V5.6l9.2-1.8v11.8' }), React.createElement('circle', { cx: 6.9, cy: 17.8, r: 2.6, ...solid }), React.createElement('circle', { cx: 16.1, cy: 15.6, r: 2.6, ...solid }));
    default: return null;
  }
}

export { widgetClamp, WidgetIcon };

export function CinemaIcon({ size = 18 }) {
  return React.createElement('svg', {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
  },
  React.createElement('rect', { x: 3, y: 4.5, width: 18, height: 13.5, rx: 2.5 }),
  React.createElement('path', { d: 'M10 9.2v5.6l4.8-2.8L10 9.2z', fill: 'currentColor', stroke: 'none' }),
  React.createElement('path', { d: 'M7.5 21h9' }),
  React.createElement('path', { d: 'M12 18v3' }));
}
