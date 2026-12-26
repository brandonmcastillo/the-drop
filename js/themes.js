// Workshop profile themes: ring colors + badge shown on every avatar.
export const THEMES = [
  { id: 'santa',    name: 'Santa',        emoji: '🎅', c1: '#e63946', c2: '#ffffff' },
  { id: 'elf',      name: 'Elf',          emoji: '🧝', c1: '#2a9d4b', c2: '#f4d35e' },
  { id: 'reindeer', name: 'Reindeer',     emoji: '🦌', c1: '#8d5a2b', c2: '#e63946' },
  { id: 'snowman',  name: 'Snowman',      emoji: '⛄', c1: '#bfe3ff', c2: '#ff8c42' },
  { id: 'ginger',   name: 'Gingerbread',  emoji: '🍪', c1: '#b5651d', c2: '#fff1e0' },
  { id: 'candy',    name: 'Candy Cane',   emoji: '🍭', c1: '#ff4d6d', c2: '#ffffff' },
  { id: 'tree',     name: 'Evergreen',    emoji: '🎄', c1: '#1b7f4a', c2: '#ffd166' },
  { id: 'star',     name: 'North Star',   emoji: '⭐', c1: '#ffd166', c2: '#fff7cc' },
  { id: 'penguin',  name: 'Penguin',      emoji: '🐧', c1: '#22303f', c2: '#ffb703' },
  { id: 'flake',    name: 'Snowflake',    emoji: '❄️', c1: '#4cc9f0', c2: '#e0fbfc' },
  { id: 'gift',     name: 'Present',      emoji: '🎁', c1: '#9d4edd', c2: '#ffd166' },
  { id: 'bell',     name: 'Jingle Bell',  emoji: '🔔', c1: '#f4a100', c2: '#c1121f' },
  { id: 'cocoa',    name: 'Hot Cocoa',    emoji: '☕', c1: '#6f4e37', c2: '#ffc8dd' },
  { id: 'holly',    name: 'Holly',        emoji: '🌿', c1: '#0b6e4f', c2: '#d00000' },
  { id: 'bear',     name: 'Polar Bear',   emoji: '🐻‍❄️', c1: '#dff3ff', c2: '#90caf9' },
  { id: 'sleigh',   name: 'Sleigh',       emoji: '🛷', c1: '#c1121f', c2: '#ffd166' },
];
export const themeById = id => THEMES.find(t => t.id === id) || THEMES[0];

// Draws a round themed avatar (photo or initial) onto a square canvas.
export function drawAvatar(canvas, { name = '?', theme, img = null }) {
  const th = typeof theme === 'string' || !theme ? themeById(theme) : theme, s = canvas.width, g = canvas.getContext('2d'), c = s / 2, r = s * 0.40;
  g.clearRect(0, 0, s, s);
  const ring = g.createLinearGradient(0, 0, s, s); ring.addColorStop(0, th.c1); ring.addColorStop(1, th.c2);
  g.fillStyle = ring; g.beginPath(); g.arc(c, c, r + s * 0.07, 0, 7); g.fill();
  g.save(); g.beginPath(); g.arc(c, c, r, 0, 7); g.clip();
  if (img) { const m = Math.min(img.width, img.height); g.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, c - r, c - r, r * 2, r * 2); }
  else { g.fillStyle = '#16324f'; g.fillRect(0, 0, s, s); g.fillStyle = '#fff'; g.font = `800 ${s * 0.42}px system-ui,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText((name.trim()[0] || '?').toUpperCase(), c, c + s * 0.02); }
  g.restore();
  g.font = `${s * 0.27}px system-ui,"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(th.emoji, s * 0.84, s * 0.84);
}
