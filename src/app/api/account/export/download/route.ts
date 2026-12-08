import { getExportPayloadByToken } from "@/lib/account/export";

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token");
  if (!token || token.length < 20) {
    return new Response("Missing or invalid token", { status: 400 });
  }

  try {
    const result = await getExportPayloadByToken(token);
    if (!result.ok) {
      return new Response(result.error, { status: result.status });
    }

    return new Response(result.json, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="ascend-export-${result.organizationId.slice(0, 8)}.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return new Response(
      error instanceof Error ? error.message : "Download failed",
      { status: 500 }
    );
  }
}
