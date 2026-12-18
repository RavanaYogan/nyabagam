/**
 * Runs in the diary window before the page, with no access to Node.
 *
 * The app draws its own title bar: the diary's top bar takes the place of the
 * Windows one, and Windows only keeps its three buttons in the corner. Two
 * things make that work. The page is told it is inside the app, so the bar can
 * show the name and leave room for the buttons. And the buttons are told which
 * theme the page is in and how tall the bar is, so they sit on it in matching
 * colours instead of as a grey block.
 *
 * It also opens the app's menu from the name in the bar.
 */
const { ipcRenderer } = require('electron');

function report() {
  const root = document.documentElement;
  const bar = document.querySelector('header');
  ipcRenderer.send('nyabagam:title-bar', {
    theme: root.dataset.theme === 'dark' ? 'dark' : 'light',
    height: bar ? Math.round(bar.getBoundingClientRect().height) : 0,
  });
}

window.addEventListener('DOMContentLoaded', () => {
  document.documentElement.dataset.desktop = 'true';
  report();

  // Settings can switch the theme without a reload, and the bar's height
  // settles once the fonts have loaded.
  new MutationObserver(report).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
  const bar = document.querySelector('header');
  if (bar) new ResizeObserver(report).observe(bar);
});

// The name in the bar opens the app's menu. Windows shows no menu bar on a
// window that draws its own title bar, so this is the way to File, View and
// Help. Delegated, because the page re-renders the bar as it navigates.
document.addEventListener('click', (event) => {
  const button = event.target instanceof Element ? event.target.closest('[data-app-menu]') : null;
  if (!button) return;
  const box = button.getBoundingClientRect();
  ipcRenderer.send('nyabagam:menu', { x: Math.round(box.left), y: Math.round(box.bottom + 4) });
});
