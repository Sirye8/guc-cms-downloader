// Colour theme and look of the CMS pages. Runs before the page is drawn, so it never flashes.

const THEME_DEFAULTS = {
  mode: 'system', // 'original' | 'light' | 'dark' | 'system'
  darkStyle: 'dark', // 'dark' | 'midnight' | 'amoled'
  accent: 'blue',
  modern: true,
  animations: true
};
const DARK_STYLES = { dark: 'Dark', midnight: 'Midnight', amoled: 'Black' };
const ACCENTS = { blue: 'Blue', teal: 'Teal', green: 'Green', orange: 'Orange', rose: 'Rose', violet: 'Violet' };

const getTheme = () => ({ ...THEME_DEFAULTS, ...readStore(KEYS.theme) });
const systemDark = matchMedia('(prefers-color-scheme: dark)');

function applyTheme() {
  const theme = getTheme();
  const styled = theme.mode !== 'original';
  const dark = theme.mode === 'dark' || (theme.mode === 'system' && systemDark.matches);
  const root = document.documentElement;
  root.dataset.gucScheme = dark ? 'dark' : 'light';
  root.dataset.gucTheme = dark ? theme.darkStyle : 'light';
  root.dataset.gucAccent = theme.accent;
  root.toggleAttribute('data-guc-styled', styled);
  root.toggleAttribute('data-guc-modern', styled && theme.modern);
  root.toggleAttribute('data-guc-still', !theme.animations);
  fixInlineColors(dark);
}

function setTheme(changes) {
  writeStore(KEYS.theme, { ...getTheme(), ...changes });
  const root = document.documentElement;
  if (getTheme().animations) {
    // Fade between themes instead of switching hard
    root.setAttribute('data-guc-fading', '');
    setTimeout(() => root.removeAttribute('data-guc-fading'), 260);
  }
  applyTheme();
}

// --- Colours written into the page's own text ---
// Announcements often use inline colours chosen for a white page. On dark themes, keep their hue
// but lift the lightness until they are readable.
const originalColors = new WeakMap();

function colorForDark(color) {
  const [r, g, b] = (color.match(/[\d.]+/g) || []).map(Number);
  if (b === undefined) return null;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 510;
  if (max - min < 24) return lightness > 0.6 ? null : 'inherit'; // greys become normal text
  const delta = max - min;
  const hue = 60 * (max === r ? ((g - b) / delta + 6) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4);
  return `hsl(${Math.round(hue)} 85% 78%)`;
}

function fixInlineColors(dark) {
  if (!document.body) return;
  document.querySelectorAll('.app-main__inner [style*="color"], .app-main__inner font[color], .app-main__inner [style*="background"]').forEach(node => {
    if (node.closest('.guc-ui') || node.classList.contains('menu-header-image')) return;
    if (!originalColors.has(node)) {
      originalColors.set(node, { color: node.style.color, background: node.style.backgroundColor, computed: node.style.color || node.getAttribute('color') });
    }
    const original = originalColors.get(node);
    node.style.color = original.color;
    node.style.backgroundColor = original.background;
    if (!dark) return;
    if (original.computed) {
      node.style.color = original.color || original.computed;
      const probe = node.style.color;
      const context = Object.assign(document.createElement('span'), { style: `color:${probe};display:none` });
      document.body.append(context);
      node.style.color = colorForDark(getComputedStyle(context).color) || probe;
      context.remove();
    }
    if (original.background && node.tagName !== 'INPUT') node.style.backgroundColor = 'transparent';
  });
}

applyTheme();
systemDark.addEventListener('change', applyTheme);
document.addEventListener('DOMContentLoaded', () => fixInlineColors(document.documentElement.dataset.gucScheme === 'dark'));
window.addEventListener('storage', event => { if (event.key === KEYS.theme) applyTheme(); });
