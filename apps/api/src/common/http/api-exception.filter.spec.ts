import { type ArgumentsHost } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import { NotFoundError } from '../errors/domain-error.js';
import { ApiExceptionFilter } from './api-exception.filter.js';

describe('ApiExceptionFilter', () => {
  it('hands non-HTTP errors back untouched, so GraphQL can format them itself', () => {
    const switchToHttp = vi.fn();
    const host = { getType: () => 'graphql', switchToHttp } as unknown as ArgumentsHost;
    const error = new NotFoundError();

    const result = new ApiExceptionFilter().catch(error, host);

    expect(result).toBe(error);
    expect(switchToHttp).not.toHaveBeenCalled();
  });
});
