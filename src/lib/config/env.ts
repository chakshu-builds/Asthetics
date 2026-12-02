import { getPublicSiteUrl } from "@/lib/config/siteUrl";

/**
 * Startup environment validation for production deployments.
 */
export interface EnvValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export function validateProductionEnv(
  env: NodeJS.ProcessEnv = process.env
): EnvValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!env.DATABASE_URL?.trim()) {
    errors.push("DATABASE_URL is required.");
  }

  const isProd = env.NODE_ENV === "production";
  const adminSecret = env.ADMIN_SESSION_SECRET?.trim() ?? "";
  if (isProd && adminSecret.length < 32) {
    errors.push("ADMIN_SESSION_SECRET must be at least 32 characters in production.");
  } else if (!adminSecret) {
    warnings.push("ADMIN_SESSION_SECRET is not set (using development fallback).");
  }

  const linkSecret =
    env.RESERVATION_LINK_SECRET?.trim() || adminSecret;
  if (isProd && linkSecret.length < 32) {
    errors.push("RESERVATION_LINK_SECRET must be at least 32 characters in production.");
  }

  if (env.EMAIL_MODE === "resend" && !env.RESEND_API_KEY?.trim()) {
    errors.push("RESEND_API_KEY is required when EMAIL_MODE=resend.");
  }

  if (env.EMAIL_MODE === "smtp") {
    const smtpPass = env.SMTP_PASSWORD?.trim() || env.SMTP_PASS?.trim();
    if (!env.SMTP_HOST?.trim() || !env.SMTP_USER?.trim() || !smtpPass) {
      errors.push(
        "SMTP_HOST, SMTP_USER, and SMTP_PASSWORD are required when EMAIL_MODE=smtp."
      );
    }
  }

  const recipientMode = env.EMAIL_RECIPIENT_MODE?.trim().toLowerCase();
  if (recipientMode && recipientMode !== "restricted" && recipientMode !== "public") {
    errors.push("EMAIL_RECIPIENT_MODE must be 'restricted' or 'public'.");
  }
  if (recipientMode === "restricted" && !env.EMAIL_ALLOWED_RECIPIENTS?.trim()) {
    warnings.push(
      "EMAIL_RECIPIENT_MODE=restricted is set without EMAIL_ALLOWED_RECIPIENTS; live emails will be blocked."
    );
  }

  if (isProd && env.EMAIL_MODE !== "resend" && env.EMAIL_MODE !== "smtp") {
    warnings.push(
      "EMAIL_MODE is not set to 'resend' or 'smtp'; emails are running in preview mode."
    );
  }

  const prevEnv = process.env;
  const siteUrl =
    env.NEXT_PUBLIC_SITE_URL?.trim() ||
    env.APP_BASE_URL?.trim() ||
    (env === prevEnv ? getPublicSiteUrl() : "");
  if (isProd && (!siteUrl || /localhost|127\.0\.0\.1/i.test(siteUrl))) {
    warnings.push(
      "NEXT_PUBLIC_SITE_URL / APP_BASE_URL is unset or points to localhost in production."
    );
  }

  if (
    env.EMAIL_MODE === "resend" &&
    (!env.EMAIL_FROM?.trim() || /\.example\b/i.test(env.EMAIL_FROM))
  ) {
    warnings.push(
      "EMAIL_FROM should be configured with a verified sender domain when EMAIL_MODE=resend."
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}
