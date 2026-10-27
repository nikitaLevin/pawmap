import { type DataSource } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';

import { DatabaseProbe } from './database.probe.js';

function dataSourceWith(query: DataSource['query']): DataSource {
  return { query } as unknown as DataSource;
}

describe('DatabaseProbe', () => {
  it('is named postgres', () => {
    expect(new DatabaseProbe(dataSourceWith(vi.fn())).name).toBe('postgres');
  });

  it('pings with a trivial query', async () => {
    const query = vi.fn().mockResolvedValue([{ '?column?': 1 }]);

    await new DatabaseProbe(dataSourceWith(query)).ping();

    expect(query).toHaveBeenCalledWith('SELECT 1');
  });

  it('propagates a failed query', async () => {
    const query = vi.fn().mockRejectedValue(new Error('Connection terminated'));

    await expect(new DatabaseProbe(dataSourceWith(query)).ping()).rejects.toThrow(
      'Connection terminated',
    );
  });
});
