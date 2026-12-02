import type { NextRequest } from "next/server";

export class RequestBodyError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly statusCode: number
  ) {
    super(message);
    this.name = "RequestBodyError";
  }
}

/**
 * Reads and parses a JSON request body while enforcing a strict byte-size limit
 * to prevent memory exhaustion / oversized payload attacks.
 */
export async function readJsonBodyWithLimit(
  req: NextRequest,
  maxBytes: number = 32_768
): Promise<unknown> {
  const contentLength = req.headers.get("content-length");
  if (contentLength) {
    const declared = Number.parseInt(contentLength, 10);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new RequestBodyError(
        `Request payload exceeds maximum allowed size (${maxBytes} bytes).`,
        "PAYLOAD_TOO_LARGE",
        413
      );
    }
  }

  let rawText: string;
  try {
    rawText = await req.text();
  } catch {
    throw new RequestBodyError("Unable to read request body.", "INVALID_BODY", 400);
  }

  if (Buffer.byteLength(rawText, "utf8") > maxBytes) {
    throw new RequestBodyError(
      `Request payload exceeds maximum allowed size (${maxBytes} bytes).`,
      "PAYLOAD_TOO_LARGE",
      413
    );
  }

  try {
    return JSON.parse(rawText);
  } catch {
    throw new RequestBodyError("Invalid JSON request body.", "INVALID_JSON", 400);
  }
}
