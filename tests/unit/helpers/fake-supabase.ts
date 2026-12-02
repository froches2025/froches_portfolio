import { vi } from "vitest";

// A stand-in for the Supabase client in server-action tests. Every call is
// recorded, and each table, RPC and Storage call answers from a handler the
// test supplies, so tests state exactly what the database "returns".

type Result = {
  data?: unknown;
  error?: { message: string; code?: string } | null;
};

export type TableCall = {
  table: string;
  op: "select" | "insert" | "update";
  values?: unknown;
  columns?: string;
  filters: [string, string, unknown][];
};

export type Handlers = {
  table?: (call: TableCall) => Result;
  rpc?: (fn: string, params: Record<string, unknown>) => Result;
  remove?: (bucket: string, paths: string[]) => Result;
  signedUpload?: (bucket: string, path: string) => Result;
};

export function fakeSupabase(handlers: Handlers = {}) {
  const tableCalls: TableCall[] = [];
  const rpcCalls: [string, Record<string, unknown>][] = [];
  const removed: [string, string[]][] = [];
  const signed: [string, string][] = [];

  function builder(table: string) {
    const call: TableCall = { table, op: "select", filters: [] };
    const answer = async () => {
      tableCalls.push(call);
      const result = handlers.table?.(call) ?? { data: null, error: null };
      return { data: result.data ?? null, error: result.error ?? null };
    };
    const chain = {
      select(columns?: string) {
        call.columns = columns;
        return chain;
      },
      insert(values: unknown) {
        call.op = "insert";
        call.values = values;
        return chain;
      },
      update(values: unknown) {
        call.op = "update";
        call.values = values;
        return chain;
      },
      eq(column: string, value: unknown) {
        call.filters.push(["eq", column, value]);
        return chain;
      },
      in(column: string, value: unknown) {
        call.filters.push(["in", column, value]);
        return chain;
      },
      order() {
        return chain;
      },
      maybeSingle: answer,
      single: answer,
      then(
        resolve: (value: unknown) => unknown,
        reject?: (error: unknown) => unknown,
      ) {
        return answer().then(resolve, reject);
      },
    };
    return chain;
  }

  const client = {
    from: vi.fn(builder),
    rpc: vi.fn(async (fn: string, params: Record<string, unknown>) => {
      rpcCalls.push([fn, params]);
      const result = handlers.rpc?.(fn, params) ?? { data: null, error: null };
      return { data: result.data ?? null, error: result.error ?? null };
    }),
    storage: {
      from: (bucket: string) => ({
        remove: async (paths: string[]) => {
          removed.push([bucket, paths]);
          const result = handlers.remove?.(bucket, paths) ?? {
            data: [],
            error: null,
          };
          return { data: result.data ?? null, error: result.error ?? null };
        },
        createSignedUploadUrl: async (path: string) => {
          signed.push([bucket, path]);
          const result = handlers.signedUpload?.(bucket, path) ?? {
            data: {
              path,
              token: "token",
              signedUrl: `http://127.0.0.1:54321/storage/v1/object/upload/sign/${bucket}/${path}?token=token`,
            },
          };
          return { data: result.data ?? null, error: result.error ?? null };
        },
      }),
    },
  };

  return { client, tableCalls, rpcCalls, removed, signed };
}
