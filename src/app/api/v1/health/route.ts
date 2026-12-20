export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ success: true, data: { status: "ok" }, error: null });
}
