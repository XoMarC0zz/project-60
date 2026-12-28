// The muscle heatmap: a front and back figure, each muscle filled by how much
// of this week's planned sets are done. `fill(muscle)` returns a colour.

const base = `
  <circle cx="80" cy="24" r="15"/><rect x="73" y="36" width="14" height="14" rx="5"/>
  <path d="M46 56 Q80 44 114 56 L108 150 Q80 160 52 150 Z"/>
  <rect x="52" y="140" width="56" height="38" rx="16"/>
  <ellipse cx="38" cy="92" rx="12" ry="28"/><ellipse cx="122" cy="92" rx="12" ry="28"/>
  <ellipse cx="31" cy="142" rx="9" ry="25"/><ellipse cx="129" cy="142" rx="9" ry="25"/>
  <circle cx="28" cy="172" r="7"/><circle cx="132" cy="172" r="7"/>
  <ellipse cx="65" cy="212" rx="17" ry="44"/><ellipse cx="95" cy="212" rx="17" ry="44"/>
  <ellipse cx="63" cy="288" rx="11" ry="34"/><ellipse cx="97" cy="288" rx="11" ry="34"/>`;

const pair = (cx, cy, rx, ry) =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/><ellipse cx="${160 - cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>`;

const FRONT = {
  side_delts: pair(44, 66, 11, 12),
  chest: '<rect x="57" y="60" width="21" height="25" rx="9"/><rect x="82" y="60" width="21" height="25" rx="9"/>',
  biceps: pair(38, 96, 8, 17),
  forearms: pair(31, 142, 6, 19),
  abs: '<rect x="67" y="91" width="26" height="50" rx="9"/>',
  quads: pair(62, 210, 11, 35),
  adductors: pair(76, 200, 4, 22),
  calves: pair(63, 286, 7, 24),
};
const BACK = {
  rear_delts: pair(44, 66, 11, 12),
  back: '<path d="M57 60 L103 60 L97 126 Q80 136 63 126 Z"/>',
  triceps: pair(38, 96, 8, 17),
  forearms: pair(31, 142, 6, 19),
  glutes: pair(67, 160, 12, 13),
  hamstrings: pair(64, 214, 11, 31),
  calves: pair(63, 282, 8, 25),
};

const fig = (parts, fill, x, label) => `<g transform="translate(${x} 0)">
  <g fill="var(--body)">${base}</g>
  ${Object.entries(parts).map(([m, d]) => `<g fill="${fill(m)}">${d}</g>`).join('')}
  <text x="80" y="342" text-anchor="middle" fill="var(--mute)" font-size="13" font-weight="600">${label}</text></g>`;

export const bodyMap = fill =>
  `<svg class="bodymap" viewBox="0 0 330 350" role="img" aria-label="Muscle heatmap">${fig(FRONT, fill, 0, 'Front')}${fig(BACK, fill, 170, 'Back')}</svg>`;
