import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseAl } from '../../../src/core/parser/parser';
import {
  applyEdits,
  findTarget,
  improveReadability,
} from '../../../src/core/readability/improve-readability';
import type { RuleId } from '../../../src/core/readability/rule';
import { RULE_IDS } from '../../../src/core/readability/rule';
import { trace } from './al-interpreter';

const PROGRAMS = 800;
const RUNS = 12;

/** Small deterministic generator, so that a failure can be repeated. */
function createRandom(seed: number): (limit: number) => number {
  let state = seed;
  return (limit) => {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
    return (state >> 8) % limit;
  };
}

class ProgramGenerator {
  private calls = 0;

  constructor(
    private readonly random: (limit: number) => number,
    private readonly returns: boolean,
    private readonly hasComments: boolean,
  ) {}

  list(depth: number): string {
    const count = 1 + this.random(3);
    return Array.from({ length: count }, () => `${this.statement(depth)};`).join(this.gap());
  }

  private statement(depth: number): string {
    const kind = depth <= 0 ? this.random(3) : this.random(15);
    switch (kind) {
      case 0:
      case 1:
        return this.action();
      case 2:
        return this.leave();
      case 3:
        return '';
      case 4:
        return `repeat ${this.list(depth - 1)} until ${this.condition(2)}`;
      case 5:
        return `while ${this.condition(2)} do ${this.body(depth - 1)}`;
      case 6:
        return `case X of 1: ${this.body(depth - 1)}; 2: ${this.body(depth - 1)}; else ${this.list(depth - 1)} end`;
      case 7:
        return this.chain(depth);
      case 8:
      case 9:
      case 10:
        return `if ${this.condition(2)} then ${this.closedBody(depth - 1)} else ${this.body(depth - 1)}`;
      case 11:
        return `with R do ${this.body(depth - 1)}`;
      default:
        return `if ${this.condition(2)} then ${this.body(depth - 1)}`;
    }
  }

  private chain(depth: number): string {
    const branches = [0, 1, 2, 3].map(
      (value) => `if X = ${String(value)} then ${this.closedBody(depth - 1)}`,
    );
    return `${branches.join(' else ')} else ${this.body(depth - 1)}`;
  }

  /** Cannot end with an `if` that would take the `else` after it. */
  private closedBody(depth: number): string {
    return this.random(3) === 0
      ? this.action()
      : `begin${this.gap()}${this.list(depth)}${this.gap()}end`;
  }

  private body(depth: number): string {
    return this.random(2) === 0 ? this.closedBody(depth) : this.statement(depth);
  }

  private action(): string {
    this.calls += 1;
    return `Do${String(this.calls)}()`;
  }

  private leave(): string {
    switch (this.random(4)) {
      case 0:
        return 'exit';
      case 1:
        return `Error('x')`;
      default:
        return this.returns ? (['exit(true)', 'exit(false)'][this.random(2)] ?? '') : this.action();
    }
  }

  private condition(depth: number): string {
    const call = `C${String(this.random(5))}()`;
    if (depth === 0) {
      return call;
    }
    const inner = (): string => this.condition(depth - 1);
    const operator = ['=', '<>', '<', '>', '<=', '>='][this.random(6)] ?? '=';
    const conditions = [
      () => call,
      () => `not ${call}`,
      () => `not (${inner()})`,
      () => `(${inner()}) and (${inner()})`,
      () => `(${inner()}) or not (${inner()})`,
      () => `${call} ${operator} C9()`,
      () => `not (${call} ${operator} C9())`,
      () => `${call} = true`,
      () => `${call} <> true`,
      () => `(${call} = false) and (${inner()})`,
    ];
    return (conditions[this.random(conditions.length)] ?? (() => call))();
  }

  /** Comments may be anywhere between statements. */
  private gap(): string {
    this.calls += 1;
    const comment = [` // c${String(this.calls)}\n`, ` /* c${String(this.calls)} */ `][
      this.random(8)
    ];
    if (comment !== undefined && this.hasComments) {
      return comment;
    }
    return this.random(3) === 0 ? ' ' : '\n        ';
  }
}

function program(seed: number): string {
  const random = createRandom(seed);
  const returns = random(2) === 0;
  const list = new ProgramGenerator(random, returns, random(2) === 0).list(1 + (seed % 4));
  const signature = returns ? 'P(X: Integer): Boolean' : 'P(X: Integer)';
  const newLine = random(3) === 0 ? '\r\n' : '\n';
  return `codeunit 1 A\n{\n    procedure ${signature}\n    begin\n        ${list}\n    end;\n}\n`.replaceAll(
    '\n',
    newLine,
  );
}

function bodyOf(source: string): string {
  return source.slice(source.indexOf('begin'), source.lastIndexOf('}'));
}

describe('improveReadability keeps the behaviour', () => {
  it(`of ${String(PROGRAMS)} random programs, and is stable after one run`, () => {
    const used = new Set<RuleId>();
    for (let seed = 1; seed <= PROGRAMS; seed += 1) {
      const before = program(seed);
      const improve = (source: string): string => {
        const options = { runtime: 15, useContinue: true, ifChainToCase: true };
        const file = parseAl(source);
        const target = findTarget(file, source.indexOf('begin'), 'object');
        const plan = improveReadability(source, file, target, options);
        assert.deepEqual(plan.skipped, [], source);
        for (const id of plan.applied.keys()) {
          used.add(id);
        }
        return applyEdits(source, plan.edits);
      };
      const after = improve(before);

      assert.equal(improve(after), after, `not stable:\n${before}`);
      const random = createRandom(seed * 7919);
      for (let run = 0; run < RUNS; run += 1) {
        const answers = Array.from({ length: 17 }, () => random(2));
        assert.deepEqual(
          trace(bodyOf(after), answers),
          trace(bodyOf(before), answers),
          `seed ${String(seed)}:\n${before}\n${after}`,
        );
      }
    }
    assert.deepEqual(
      [...RULE_IDS].filter((id) => !used.has(id)),
      [],
      'rules that never ran',
    );
  });

  it('is a test that can fail', () => {
    const answers = [1, 0];
    const changed = trace('begin if C1() then Do1(); Do2(); end;', answers);
    const original = trace('begin if not C1() then Do1(); Do2(); end;', answers);
    assert.notDeepEqual(changed, original);
  });
});
