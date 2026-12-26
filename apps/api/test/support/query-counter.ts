import { type DataSource, type Logger } from 'typeorm';

export interface QueryCounter {
  /** Every SQL statement run since the counter started (or was last reset), in order. */
  readonly queries: () => readonly string[];
  reset(): void;
  /** Puts the original logger back. */
  stop(): void;
}

/**
 * Records the SQL the app runs. TypeORM's Postgres query runner calls
 * `dataSource.logger.logQuery(sql, …)` before every statement, whatever the `logging` option
 * (logging stays off; the original logger still decides whether to print). Wrapping that
 * logger counts real round trips to Postgres, including ones no repository method names.
 */
export function countQueries(dataSource: DataSource): QueryCounter {
  const original = dataSource.logger;
  let recorded: string[] = [];
  const recording: Logger = new Proxy(original, {
    get(target, property, receiver) {
      if (property === 'logQuery') {
        return (...args: Parameters<Logger['logQuery']>) => {
          recorded = [...recorded, args[0]];
          target.logQuery(...args);
        };
      }
      return Reflect.get(target, property, receiver) as unknown;
    },
  });
  setLogger(dataSource, recording);
  return {
    queries: () => recorded,
    reset: () => {
      recorded = [];
    },
    stop: () => {
      setLogger(dataSource, original);
    },
  };
}

function setLogger(dataSource: DataSource, logger: Logger): void {
  // `logger` is readonly in TypeORM's types, but a plain property the query runners read each time.
  Object.defineProperty(dataSource, 'logger', {
    value: logger,
    configurable: true,
    writable: true,
  });
}

/** Statements that read the `dogs` table (`FROM "dogs"` as TypeORM writes it). */
export function dogReads(queries: readonly string[]): readonly string[] {
  return queries.filter((sql) => /^\s*SELECT\b/i.test(sql) && /\bFROM "dogs"/.test(sql));
}
