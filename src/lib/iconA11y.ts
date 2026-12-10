// Decorative icons are hidden from screen readers by default (A11Y 2026-12-11, O6).
//
// lucide-react 0.462 draws every icon as a bare <svg> with no aria-hidden, so
// some screen readers announce "image" or "group" for each one. Later lucide
// versions hide an icon unless it is given an aria-* prop, role or title; this
// module gives 0.462 that same default. Every lucide icon renders through the
// one exported `Icon` component (createLucideIcon -> Icon), so wrapping its
// render function once covers the whole app, with no change at the call sites.
//
// - Icon only, inside a control: the CONTROL needs the name (aria-label on the
//   button or link); the icon stays hidden. A test guards this (iconA11y.test).
// - An icon that carries meaning on its own: pass aria-label (and role="img"),
//   or aria-hidden={false}, and it is left alone.
//
// Imported once from App.tsx (browser and pre-render) and from the test setup.
import { Icon } from 'lucide-react';

type Props = Record<string, unknown>;
type ForwardRefRender = (props: Props, ref: unknown) => unknown;
type ForwardRefObject = { render: ForwardRefRender; __womanieA11y?: true };

export function hasA11yProp(props: Props): boolean {
  return Object.keys(props).some(
    (k) => k.startsWith('aria-') || k === 'role' || k === 'title',
  );
}

const icon = Icon as unknown as ForwardRefObject;
if (typeof icon.render === 'function' && !icon.__womanieA11y) {
  const render = icon.render;
  icon.render = (props, ref) =>
    render(hasA11yProp(props) ? props : { ...props, 'aria-hidden': 'true' }, ref);
  icon.__womanieA11y = true;
}
