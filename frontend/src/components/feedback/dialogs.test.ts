import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

function browserCalls(path: string, source: string) {
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
  const violations: string[] = [];
  function visit(node: ts.Node) {
    if (ts.isCallExpression(node)) {
      const target = node.expression.getText(file).replace(/[\s()?!]/g, '');
      if (/^(?:(?:window|globalThis|self)(?:\.|\[['"]))?(?:alert|confirm|prompt|input)(?:['"]\])?$/.test(target)) {
        const { line } = file.getLineAndCharacterOfPosition(node.getStart());
        violations.push(`${path}:${line + 1} ${target}`);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  return violations;
}

test('detects native dialogs without flagging strings or PWA installation', () => {
  assert.equal(browserCalls('example.ts', `alert(1); window.confirm(''); globalThis['prompt'](); event.prompt(); 'alert(1)'`).length, 3);
});

test('the frontend uses shared dialogs and feedback', () => {
  const frontend = fileURLToPath(new URL('../../../', import.meta.url));
  const violations = ['src', 'public'].flatMap(dir => readdirSync(join(frontend, dir), { recursive: true, encoding: 'utf8' })
    .filter(path => /\.[jt]sx?$/.test(path) && !path.includes('.test.'))
    .flatMap(path => browserCalls(dir + '/' + path, readFileSync(join(frontend, dir, path), 'utf8'))));
  assert.deepEqual(violations, []);
});
