/**
 * Upgrades legacy `sslmode=require` / `prefer` / `verify-ca` parameters to
 * `sslmode=verify-full` so `pg` / `pg-connection-string` enforces full TLS
 * certificate verification without deprecation warnings.
 * Local non-TLS URLs without `sslmode` are preserved as-is.
 */
export function normalizePgSslMode(connectionString: string): string {
  try {
    const parsed = new URL(connectionString);
    const sslmode = parsed.searchParams.get("sslmode")?.toLowerCase();
    if (
      sslmode === "require" ||
      sslmode === "prefer" ||
      sslmode === "verify-ca"
    ) {
      parsed.searchParams.set("sslmode", "verify-full");
      return parsed.toString();
    }
    return connectionString;
  } catch {
    return connectionString;
  }
}
