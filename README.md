# 3D Dice Roller

Roll 3D dice with realistic physics, at real-life speed: <https://dice-roller.iekosmadakis.com>. Built with React, three.js and cannon-es.

- 1 to 6 dice of any mix (say a d20 and 2d6): d4, d6, d8, d10, d12, d20, in six colours
- Throw with the button or Space, or drag the dice and flick them
- Shake a phone to rattle the dice in your hand; they're thrown when it stops, as hard as it was shaken
- Fair: each die leaves the hand in a random orientation, and tests check every type for bias
- A sound for every hit, at the moment it happens, and vibration for the hard ones
- Roll history, light and dark themes, and settings kept between visits
- Installable, and works offline

## Development

Requires Node.js 26 (see `.nvmrc`). Run `npm install`, then:

| Command | Description |
| --- | --- |
| `npm run dev` | Dev server at http://localhost:5173 |
| `npm test` | Tests (Vitest) |
| `npm run lint` | ESLint |
| `npm run build` | Production build in `build/` |
| `npm run preview` | Serve the production build |

CI runs lint, tests and build on every push and pull request.

## Structure

```
src/
├── App.jsx           state and layout
├── components/       canvas, settings, roll controls, history
├── hooks/            saved settings, theme, shake, Space key, sound and vibration
├── dice/
│   ├── shapes.js     die shapes and face values, shared by physics and drawing
│   ├── physics.js    simulation, the hand that holds and flicks the dice, and reading each roll
│   ├── camera.js     camera, and walls that keep the dice in view
│   ├── models.js     3D models with rounded edges (rounded.js; the d6 in d6.js), colours in colors.js
│   ├── sounds.js     impact sounds, synthesised for the table, walls and other dice
│   └── DiceWorld.js  scene, shadows (contactShadow.js) and dragging, drawn only while dice move
├── rolls.js          totals and formatting
└── sw.js             service worker; the build adds its file list
```

## Deployment

Each push to `main` deploys to Vercel: `vercel.json` runs `npm run build` and serves `build/`.

## License

[GPL-3.0](LICENSE). Copyright (c) 2026 Ioannis E. Kosmadakis.
