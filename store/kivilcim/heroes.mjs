// The poster cut-outs of Sparkrise (store/tools/heroes.mjs): the finale's eye and the pick-ups,
// drawn by the game's own code at poster size (the sparks on their trails are trails.mjs).
/** the game draws the eye half see-through; on paper it is drawn over itself */
const solid = (item, n = 3) => Array.from({ length: n }, () => item);
const eye = (world, look = 0) => ({ w: 1300, h: 1300, items: solid({ kind: 'boss', world, cracks: 2, look, scale: 2.9 }, 4) });
const icon = (key, size, scale) => ({ w: size, h: size, items: [{ kind: 'tex', key, scale }] });
export const heroes = {
  eyePink: eye(3, 0.3),
  gem: icon('gem', 600, 8),
  star: icon('star-on', 600, 7),
  shield: icon('pw-shield', 700, 7),
  magnet: icon('pw-magnet', 700, 7),
  slow: icon('pw-slow', 700, 7),
};
