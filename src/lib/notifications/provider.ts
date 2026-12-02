import nodemailer, { type Transporter } from "nodemailer";
import { Resend } from "resend";

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey: string;
}

export interface EmailSendResult {
  provider: "resend" | "smtp" | "preview" | "mock";
  messageId: string;
}

export interface EmailProvider {
  readonly name: "resend" | "smtp" | "preview" | "mock";
  send(message: EmailMessage): Promise<EmailSendResult>;
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

export type EmailRecipientMode = "restricted" | "public";

export function getEmailRecipientMode(): EmailRecipientMode {
  const raw = process.env.EMAIL_RECIPIENT_MODE?.trim().toLowerCase();
  if (raw === "public") return "public";
  if (raw === "restricted") return "restricted";
  // Safe default: restricted if an allowlist is configured, otherwise public
  return process.env.EMAIL_ALLOWED_RECIPIENTS?.trim() ? "restricted" : "public";
}

function assertRecipientAllowed(to: string): string {
  const cleanTo = sanitizeHeaderValue(to).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTo)) {
    throw new Error("Invalid recipient email address.");
  }

  const recipientMode = getEmailRecipientMode();
  if (recipientMode === "public") {
    return cleanTo;
  }

  const rawAllow = process.env.EMAIL_ALLOWED_RECIPIENTS?.trim() || "";
  const allowed = new Set(
    rawAllow
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
  if (allowed.size === 0 || !allowed.has(cleanTo)) {
    throw new Error(
      "Recipient is not authorized in EMAIL_ALLOWED_RECIPIENTS (EMAIL_RECIPIENT_MODE=restricted)."
    );
  }
  return cleanTo;
}

export interface RecordedPreviewEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey: string;
  messageId: string;
  sentAt: string;
}

const previewStore: RecordedPreviewEmail[] = [];

export function getPreviewEmails(): readonly RecordedPreviewEmail[] {
  return previewStore;
}

export function clearPreviewEmails(): void {
  previewStore.length = 0;
}

export class PreviewEmailProvider implements EmailProvider {
  readonly name = "preview" as const;

  async send(message: EmailMessage): Promise<EmailSendResult> {
    const messageId = `preview_${message.idempotencyKey}`;
    previewStore.push({
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
      idempotencyKey: message.idempotencyKey,
      messageId,
      sentAt: new Date().toISOString(),
    });
    return { provider: this.name, messageId };
  }
}

export class ResendEmailProvider implements EmailProvider {
  readonly name = "resend" as const;
  private readonly client: Resend;
  private readonly from: string;

  constructor(apiKey: string, from: string) {
    this.client = new Resend(apiKey);
    this.from = from;
  }

  async send(message: EmailMessage): Promise<EmailSendResult> {
    const cleanTo = assertRecipientAllowed(message.to);
    const { data, error } = await this.client.emails.send(
      {
        from: this.from,
        to: [cleanTo],
        subject: sanitizeHeaderValue(message.subject),
        html: message.html,
        text: message.text,
      },
      {
        idempotencyKey: message.idempotencyKey,
      }
    );

    if (error || !data?.id) {
      throw new Error(error?.message || "Resend delivery failed");
    }

    return {
      provider: this.name,
      messageId: data.id,
    };
  }
}

export interface SmtpProviderConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

export class SMTPEmailProvider implements EmailProvider {
  readonly name = "smtp" as const;
  private readonly transporter: Transporter;
  private readonly from: string;

  constructor(config: SmtpProviderConfig, transporterOverride?: Transporter) {
    this.from = config.from;
    this.transporter =
      transporterOverride ??
      nodemailer.createTransport({
        host: config.host,
        port: config.port,
        secure: config.secure,
        requireTLS: !config.secure,
        auth: {
          user: config.user,
          pass: config.pass,
        },
        tls: {
          rejectUnauthorized: true,
          minVersion: "TLSv1.2",
        },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
      });
  }

  async send(message: EmailMessage): Promise<EmailSendResult> {
    const cleanTo = assertRecipientAllowed(message.to);
    const info = await this.transporter.sendMail({
      from: this.from,
      to: cleanTo,
      subject: sanitizeHeaderValue(message.subject),
      html: message.html,
      text: message.text,
      headers: {
        "X-Idempotency-Key": sanitizeHeaderValue(message.idempotencyKey),
      },
    });

    if (!info?.messageId) {
      throw new Error("SMTP delivery failed: missing messageId");
    }

    return {
      provider: this.name,
      messageId: info.messageId,
    };
  }
}

export function getSmtpConfigFromEnv(): SmtpProviderConfig | null {
  const host = process.env.SMTP_HOST?.trim() || "";
  const user = process.env.SMTP_USER?.trim() || "";
  const pass =
    process.env.SMTP_PASSWORD?.trim() || process.env.SMTP_PASS?.trim() || "";
  if (!host || !user || !pass) {
    return null;
  }

  const parsedPort = Number.parseInt(
    process.env.SMTP_PORT?.trim() || "465",
    10
  );
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 465;
  const secureEnv = process.env.SMTP_SECURE?.trim().toLowerCase();
  const secure =
    secureEnv === "true" ? true : secureEnv === "false" ? false : port === 465;

  const envFrom = process.env.EMAIL_FROM?.trim();
  const useEnvFrom =
    Boolean(envFrom) &&
    !/\.example\b/i.test(envFrom!) &&
    !/onboarding@resend\.dev/i.test(envFrom!);
  const from = useEnvFrom ? envFrom! : `THE ASTHETICS <${user}>`;

  return { host, port, secure, user, pass, from };
}

let testOverrideProvider: EmailProvider | null = null;

export function setEmailProviderForTests(provider: EmailProvider | null): void {
  testOverrideProvider = provider;
}

export function getEmailProvider(): EmailProvider {
  if (testOverrideProvider) {
    return testOverrideProvider;
  }

  const mode = process.env.EMAIL_MODE?.trim().toLowerCase() || "preview";

  if (mode === "smtp") {
    const smtpCfg = getSmtpConfigFromEnv();
    if (smtpCfg) {
      return new SMTPEmailProvider(smtpCfg);
    }
  }

  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from =
    process.env.EMAIL_FROM?.trim() ||
    "THE ASTHETICS <reservations@theasthetics.example>";

  if (mode === "resend" && apiKey) {
    return new ResendEmailProvider(apiKey, from);
  }

  return new PreviewEmailProvider();
}
