/**
 * CSS that gives MapLibre's popup the theme's colours. MapLibre draws the popup
 * white whatever the theme, while its text inherits the app's text colour, so
 * in the dark theme the text would be light on white.
 */
export function popupThemeCss(colors: { background: string; text: string; closeButton: string }): string {
  const tip = (anchors: string[], side: string) =>
    `${anchors.map((a) => `.maplibregl-popup-anchor-${a} .maplibregl-popup-tip`).join(',')}` +
    `{border-${side}-color:${colors.background}}`;
  return [
    `.maplibregl-popup-content{background:${colors.background};color:${colors.text}}`,
    `.maplibregl-popup-close-button{color:${colors.closeButton}}`,
    // The tip is a CSS triangle: the border facing the popup carries its colour.
    tip(['top', 'top-left', 'top-right'], 'bottom'),
    tip(['bottom', 'bottom-left', 'bottom-right'], 'top'),
    tip(['left'], 'right'),
    tip(['right'], 'left'),
  ].join('\n');
}
