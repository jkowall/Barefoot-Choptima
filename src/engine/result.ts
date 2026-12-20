/** The engine's result type: a value, or a typed error. Expected rejections never throw. */
export type Result<T, E> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };
