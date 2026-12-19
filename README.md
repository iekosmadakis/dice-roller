# 3D Dice Roller

Roll 3D dice with realistic physics: <https://dice-roller.iekosmadakis.com>. Built with React, three.js and cannon-es.

- 1 to 6 dice: d4, d6, d8, d10, d12 or d20, in six colours
- Fair: every die starts each throw in a random orientation, and the tests check each type's results for bias
- Roll with the button, the Space key or by shaking a phone
- Sound and vibration when dice land
- Roll history, light and dark themes, and settings kept between visits
- Installable, and works offline

## Development

Requires Node.js 26 (see `.nvmrc`). Run `npm install`, then:

| Command | Description |
| --- | --- |
| `npm run dev` | Dev server at http://localhost:5173 |
| `npm test` | Tests: dice shapes, fairness, dice staying in view |
| `npm run lint` | ESLint |
| `npm run build` | Production build in `build/` |
| `npm run preview` | Serve the production build |

CI runs lint, tests and build on every push and pull request.

## Structure

```
src/
├── App.jsx           state and layout
├── components/       canvas, settings, roll controls, history
├── hooks/            saved settings, theme, shake, Space key, sound
├── dice/
│   ├── shapes.js     die shapes and face values, shared by physics and drawing
│   ├── physics.js    simulation, and reading each roll once the dice settle
│   ├── camera.js     camera, and walls that keep the dice in view
│   ├── models.js     3D models (the d6 in d6.js), colours in colors.js
│   ├── sounds.js     impact sounds, synthesised
│   └── DiceWorld.js  scene, drawn only while dice move
├── rolls.js          totals and formatting
└── sw.js             service worker; the build adds its file list
```

## Deployment

Each push to `main` deploys to Vercel: `vercel.json` runs `npm run build` and serves `build/`.

## License

[GPL-3.0](LICENSE). Copyright (c) 2026 Ioannis E. Kosmadakis.
