export const archiveThemes = [
  { title: 'Matrix Standard', value: 'matrix-standard' },
  { title: 'Renraku Red', value: 'renraku-red' },
  { title: 'Shadowland Blue', value: 'shadowland-blue' },
  { title: 'Winternight Ice', value: 'winternight-ice' },
  { title: 'Emerald City Green', value: 'emerald-city-green' },
  { title: 'Saeder-Krupp Metallic', value: 'saeder-krupp-gold' },
  { title: 'Tír Tairngire', value: 'tir-tairngire' },
  { title: 'Aztechnology Sunset', value: 'aztechnology-sunset' },
  { title: 'Custom', value: 'custom' },
] as const;

export const defaultArchiveTheme = archiveThemes[0].value;

export function resolveArchiveTheme(value: string | null | undefined) {
  // Earlier development documents may still have the original preset keys.
  if (value === 'transys-frost' || value === 'glacier-host') return 'winternight-ice';
  if (value === 'mitsuhama-jade' || value === 'jade-grid') return 'emerald-city-green';
  return archiveThemes.find(theme => theme.value === value)?.value ?? defaultArchiveTheme;
}

export const archiveColorFields = [
  { name: 'atmosphere', title: 'Atmosphere', variable: '--archive-ambient', fallback: '#7135ad' },
  { name: 'routes', title: 'Routes', variable: '--archive-path', fallback: '#6ae4ff' },
  { name: 'routeStart', title: 'Route gradient start', variable: '--archive-path-start', fallback: '#737cff' },
  { name: 'currentNode', title: 'Current node', variable: '--archive-current', fallback: '#ff6adf' },
  { name: 'distantNodes', title: 'Distant nodes', variable: '--archive-distant', fallback: '#a68aff' },
] as const;

export const archiveColorPattern = /^#[\da-f]{6}$/i;

export function applyArchiveTheme(source: HTMLElement) {
  const root = document.documentElement;
  const theme = resolveArchiveTheme(source.dataset.archiveTheme);
  root.dataset.archiveTheme = theme;
  for (const { variable } of archiveColorFields) {
    const color = source.style.getPropertyValue(variable).trim();
    if (theme === 'custom' && archiveColorPattern.test(color)) root.style.setProperty(variable, color);
    else root.style.removeProperty(variable);
  }
}

export function readArchiveColors(element: HTMLElement, variables: readonly string[]) {
  // Resolve CSS color mixes to computed colors before handing them to the canvas.
  const swatch = element.ownerDocument.createElement('span');
  swatch.hidden = true;
  element.append(swatch);
  const colors = variables.map(variable => {
    swatch.style.color = `var(${variable})`;
    return getComputedStyle(swatch).color;
  });
  swatch.remove();
  return colors;
}
