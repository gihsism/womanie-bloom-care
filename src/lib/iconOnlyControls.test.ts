import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// Icons are aria-hidden by default (src/lib/iconA11y.ts). A control whose only
// content is an icon therefore needs its own name: aria-label, aria-labelledby,
// title or screen-reader-only text. This scans every .tsx under src.

const CONTROL = /^(button|a|Button|Link|NavLink|[A-Z]\w*Trigger|[A-Z]\w*Close|Toggle|ToggleGroupItem)$/;

function tsxFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return tsxFiles(p);
    return e.name.endsWith('.tsx') && !e.name.includes('.test.') ? [p] : [];
  });
}

export function iconOnlyControls(file: string, src: string): string[] {
  const icons = new Set<string>();
  for (const m of src.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]lucide-react['"]/g)) {
    for (const n of m[1].split(',')) {
      const t = n.trim().replace(/^type\s+/, '');
      if (t) icons.add(t.split(/\s+as\s+/).pop()!);
    }
  }
  if (!icons.size) return [];
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const isIcon = (n: ts.Node): boolean => {
    if (ts.isParenthesizedExpression(n)) return isIcon(n.expression);
    if (ts.isConditionalExpression(n)) return isIcon(n.whenTrue) && isIcon(n.whenFalse);
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) return isIcon(n.right);
    if (ts.isJsxExpression(n)) return !n.expression || isIcon(n.expression);
    if (ts.isJsxText(n)) return n.getText(sf).trim() === '';
    if (ts.isJsxSelfClosingElement(n)) {
      const t = n.tagName.getText(sf);
      return icons.has(t) || /(^Icon$|Icon$|\.icon$)/.test(t);
    }
    return false;
  };
  const out: string[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isJsxElement(n) && CONTROL.test(n.openingElement.tagName.getText(sf))) {
      const attrs = n.openingElement.attributes.getText(sf);
      const kids = n.children.filter((c) => !(ts.isJsxText(c) && c.getText(sf).trim() === ''));
      if (kids.length > 0 && kids.every(isIcon) && !/aria-label|aria-labelledby|\btitle=|\{\.\.\./.test(attrs)) {
        out.push(`${file}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`);
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

describe('icon-only controls have a name', () => {
  it('every button or link whose only content is an icon has aria-label (or labelledby/title/sr-only text)', () => {
    const root = path.resolve(__dirname, '..');
    const offenders = tsxFiles(root).flatMap((f) => iconOnlyControls(path.relative(root, f), fs.readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('the scan catches an unnamed icon button and passes a named one', () => {
    const imp = "import { Trash2, Circle, CheckCircle2 } from 'lucide-react';\n";
    expect(iconOnlyControls('x.tsx', `${imp}const A = () => <button onClick={f}><Trash2 className="h-4" /></button>;`)).toHaveLength(1);
    expect(iconOnlyControls('x.tsx', `${imp}const A = () => <button>{done ? <CheckCircle2 /> : <Circle />}</button>;`)).toHaveLength(1);
    expect(iconOnlyControls('x.tsx', `${imp}const A = () => <button aria-label="Delete"><Trash2 /></button>;`)).toHaveLength(0);
    expect(iconOnlyControls('x.tsx', `${imp}const A = () => <button><Trash2 /><span className="sr-only">Delete</span></button>;`)).toHaveLength(0);
    expect(iconOnlyControls('x.tsx', `${imp}const A = () => <Button><Trash2 /> Delete</Button>;`)).toHaveLength(0);
  });
});
