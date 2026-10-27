import { Injectable } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';

@Injectable()
class Dependency {
  readonly name = 'dependency';
}

@Injectable()
class Consumer {
  constructor(readonly dependency: Dependency) {}
}

// Nest resolves constructor parameters from `design:paramtypes` metadata. If the test transformer
// stops emitting it, providers are silently injected as undefined; this catches that early.
describe('decorator metadata in tests', () => {
  it('injects constructor dependencies by class', async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [Dependency, Consumer],
    }).compile();

    expect(moduleRef.get(Consumer).dependency).toBeInstanceOf(Dependency);
  });
});
