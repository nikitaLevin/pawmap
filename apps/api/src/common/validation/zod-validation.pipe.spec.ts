import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { ValidationError } from '../errors/domain-error.js';
import { ZodValidationPipe } from './zod-validation.pipe.js';

const schema = z.object({ name: z.string().trim().min(1), age: z.number().int() });

describe('ZodValidationPipe', () => {
  it('returns the parsed value, with transforms applied', () => {
    const pipe = new ZodValidationPipe(schema);

    expect(pipe.transform({ name: '  Rex ', age: 3 })).toEqual({ name: 'Rex', age: 3 });
  });

  it('throws a ValidationError (BAD_USER_INPUT) when the value does not parse', () => {
    const pipe = new ZodValidationPipe(schema);

    expect(() => pipe.transform({ name: '', age: 3 })).toThrow(ValidationError);
  });

  it('names each invalid field in the message', () => {
    const pipe = new ZodValidationPipe(schema);

    expect(() => pipe.transform({ name: '', age: 'old' })).toThrow(/name[\s\S]*age/);
  });

  it('treats a missing body as invalid rather than crashing', () => {
    const pipe = new ZodValidationPipe(schema);

    expect(() => pipe.transform(undefined)).toThrow(ValidationError);
  });

  it('never echoes the submitted values, which may include a password', () => {
    const pipe = new ZodValidationPipe(z.object({ password: z.string().min(50) }));

    expect(() => pipe.transform({ password: 'hunter2' })).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining('hunter2') as unknown }),
    );
  });
});
