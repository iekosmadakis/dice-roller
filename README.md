# 3D Dice Roller

A modern, interactive 3D dice rolling application built with React, Three.js and cannon-es. Experience realistic physics-based dice rolling with a beautiful user interface.

## Features

- 🎲 Realistic 3D dice physics simulation
- 📱 Mobile-friendly with device shake detection
- 🎯 Multiple dice support (1-4 dice)
- 📊 Roll history tracking
- 🌙 Dark/Light theme support
- 💫 Smooth animations and transitions
- 🎨 Modern, clean user interface

## Technologies Used

- React - UI Framework
- Three.js - 3D graphics rendering
- cannon-es - Physics engine
- Vite - Dev server and build tooling
- HTML5 Device Motion API - Mobile shake detection
- CSS Variables - Dynamic theming

## Getting Started

### Prerequisites

- Node.js 26 (LTS), as pinned in `.nvmrc`
- A modern web browser

### Installation

```bash
git clone https://github.com/iekosmadakis/dice-roller.git
cd dice-roller
npm install
```

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the dev server at `http://localhost:5173` |
| `npm run build` | Create a production build in `build/` |
| `npm run preview` | Serve the production build locally |

## Usage

### Desktop
- Click the "Throw the dice" button to roll
- Use the dropdown to select the number of dice (1-4)
- Toggle the history switch to view past rolls
- Switch between dark and light themes

### Mobile
- Tap the "Throw the dice" button to roll
- Shake your device to trigger a roll
- Use the same controls as desktop for dice selection and history

## Project Structure
```
dice-roller/
├── public/
│   ├── favicon.ico
│   └── favicon.svg
├── src/
│   ├── components/
│   │   └── DiceRoller.jsx
│   ├── utils/
│   │   └── diceGeometry.js
│   ├── App.jsx
│   ├── App.css
│   └── index.jsx
├── index.html
├── vercel.json
└── vite.config.js
```

## Deployment

Deployed on [Vercel](https://vercel.com/). `vercel.json` runs `npm run build`, serves `build/` and routes all other paths to `index.html`. The Node.js version comes from `engines.node` in `package.json`.

## License

This project is licensed under the **GNU General Public License v3.0 (GPLv3)**.

Copyright (c) 2026 Ioannis E. Kosmadakis

This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.

This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public License for more details.

You should have received a copy of the GNU General Public License along with this program. If not, see <https://www.gnu.org/licenses/>.