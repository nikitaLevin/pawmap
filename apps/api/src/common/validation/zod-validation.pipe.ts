import { Injectable, type PipeTransform } from '@nestjs/common';
import { type z } from 'zod';

import { ValidationError } from '../errors/domain-error.js';

/**
 * Validates and parses input with a shared zod schema (PLAN §3.1, contract-first). Failures
 * become `BAD_USER_INPUT`, naming each invalid field but never echoing the submitted values.
 * `@Body(new ZodValidationPipe(schema))` on REST; GraphQL args reuse it from step 7.
 */
@Injectable()
export class ZodValidationPipe<S extends z.ZodType> implements PipeTransform<unknown, z.infer<S>> {
  constructor(private readonly schema: S) {}

  transform(value: unknown): z.infer<S> {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      const problems = result.error.issues.map((issue) => {
        const path = issue.path.length > 0 ? issue.path.join('.') : 'input';
        return `${path}: ${issue.message}`;
      });
      throw new ValidationError(`Invalid input: ${problems.join('; ')}`);
    }
    return result.data;
  }
}
