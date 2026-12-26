declare module 'node:sqlite' {
  export class DatabaseSync {
    constructor(database: string);
    exec(query: string): void;
    prepare<T extends ReadonlyArray<unknown>>(query: string): {
      run(...values: T): { lastInsertRowid: bigint };
      get(...values: T): unknown;
      all(...values: T): unknown[];
    };
  }
}
