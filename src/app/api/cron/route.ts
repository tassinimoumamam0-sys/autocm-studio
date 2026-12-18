import { runCron } from "@/lib/automation";
import { AppError } from "@/lib/errors";
import { assertCronAuth, jsonResponse, routeError } from "@/lib/http";
import { cronRequestSchema, parseOrThrow } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

function readUserIdFromQuery(request: Request): string | undefined {
  const url = new URL(request.url);
  const userId = url.searchParams.get("userId")?.trim();
  return userId || undefined;
}

async function handle(request: Request, userId?: string): Promise<Response> {
  assertCronAuth(request);
  const summary = await runCron({ userId });
  const allFailed = summary.failed > 0 && summary.generated + summary.awaitingApproval === 0;
  return jsonResponse(
    {
      ...summary,
      serverTime: new Date().toISOString(),
    },
    allFailed ? 502 : 200,
  );
}

export async function GET(request: Request): Promise<Response> {
  try {
    return await handle(request, readUserIdFromQuery(request));
  } catch (error) {
    return routeError(error);
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    assertCronAuth(request);
    let userId = readUserIdFromQuery(request);
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const text = await request.text();
      if (text.trim()) {
        let body: unknown;
        try {
          body = JSON.parse(text);
        } catch {
          throw new AppError("Corps JSON invalide.", { status: 400, code: "INVALID_JSON" });
        }
        const parsed = parseOrThrow(cronRequestSchema, body);
        if (parsed.userId) userId = parsed.userId;
      }
    }
    return await handle(request, userId);
  } catch (error) {
    return routeError(error);
  }
}
