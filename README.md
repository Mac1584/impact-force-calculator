# Camel Collision Calculator v2.1

Inwood Tech Web Tools · **Stable**

A responsive, static GitHub Pages calculator with no build step, API key, or external service. Open `index.html` or serve the repository over HTTP; copying works best with HTTPS or localhost.

## What's new in 2.1

- Plain-English collision description and example button. A conservative, rule-based interpreter runs entirely in the browser and fills recognizable measurements; it is not an unrestricted language model. Unspecified collision conditions are retained and identified. Ambiguous or unsupported descriptions should be entered manually.
- Every field accepts numbers with supported units; canonical conversions are visible next to the field. Bare numbers continue to mean kg, km/h, seconds, meters, and a 0–1 restitution ratio in that order.
- Side-by-side setup and impact estimate, force in N and lbf, closing speed in km/h and mph, and a force-magnitude benchmark. Responsive navigation and layout, accessible field labels, and validation feedback.
- Original collision equations, default scenario, copyable summary, canonical share URLs, energy and momentum values, references, and WebMCP configuration retained. The model is educational; neither average estimate predicts peak force or injury.

## Deploy

GitHub Pages deploys from `main` at repository root. Keep the CSS, `script.js`, `units.js`, and `camel.svg` together. The calculation logic is in `script.js`; `units.js` handles unit parsing and the local description interpreter.

## Reusable regression battery

15 deterministic, browser-based cases cover the original baseline, zero motion, inelastic and elastic collisions, momentum, mixed units, plain-language parsing and ambiguity, invalid values, reset, clipboard/share URLs, and responsive accessibility checks.

From the repository root, using Python 3.10 or newer:

```sh
pip install playwright
python -m playwright install chromium
python tests/regression.py
```

The script starts its own temporary local server, reports each case, and exits nonzero if any test fails. To run against production: `python tests/regression.py --url https://mac1584.github.io/impact-force-calculator/`. Set `CHROMIUM_EXECUTABLE` if needed to use a preinstalled Chromium.

All inputs are test data. No service is required to interpret descriptions. 
