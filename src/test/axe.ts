import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// axe-core in the jsdom component tests (A11Y 2026-12-25). It is the same
// vendored copy the browser suite uses (e2e-local/vendor/axe.min.js, 4.14.1,
// MPL-2.0; see docs/e2e.md "Accessibility check"), so the repo still has no
// axe dependency. Usage, after rendering a component:
//   expect(await axeViolations(container)).toEqual([]);
//
// jsdom has no layout, so the rules that need real rendering (colour
// contrast, target size, scrollable regions) are off; those run in the
// browser suite. Everything about names, roles, labels, ARIA attributes and
// structure is checked. A component is tested on its own, not as a whole page,
// so the page-level rules (main landmark, an h1, all content in landmarks,
// heading order across the page) are off too.
const OFF = [
  'color-contrast', 'target-size', 'scrollable-region-focusable',
  'region', 'landmark-one-main', 'page-has-heading-one', 'heading-order',
];

type AxeNode = { target: string[] };
type AxeResult = { violations: { id: string; help: string; nodes: AxeNode[] }[] };
type Axe = { run: (ctx: Element, opts: object) => Promise<AxeResult> };

let axe: Axe | null = null;
function load(): Axe {
  if (axe) return axe;
  const src = readFileSync(resolve(__dirname, '../../e2e-local/vendor/axe.min.js'), 'utf8');
  // The UMD build sets window.axe when there is no module system in scope.
  (0, eval)(src);
  axe = (window as unknown as { axe: Axe }).axe;
  return axe;
}

export async function axeViolations(container: Element = document.body): Promise<string[]> {
  const rules = Object.fromEntries(OFF.map(id => [id, { enabled: false }]));
  const res = await load().run(container, { rules, resultTypes: ['violations'] });
  return res.violations.flatMap(v => v.nodes.map(n => `${v.id}: ${v.help} -> ${n.target.join(' ')}`));
}
