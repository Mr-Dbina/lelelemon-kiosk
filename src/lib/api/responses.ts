// Standard API shapes (Doc 2 Section 3.2).
export function ok<T>(data: T, status = 200): Response {
  return Response.json({ success: true, data, error: null }, { status });
}

export function fail(
  status: number,
  code: string,
  message: string,
  details: unknown[] = [],
): Response {
  return Response.json(
    { success: false, data: null, error: { code, message, details } },
    { status },
  );
}
