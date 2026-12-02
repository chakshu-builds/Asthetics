import type { NotificationType } from "@prisma/client";

export interface NotificationTemplateInput {
  type: NotificationType;
  bookingReference: string;
  guestName: string;
  tableNumber: string;
  zoneName: string;
  date: string;
  time: string;
  timezone: string;
  durationMinutes: number;
  guests: number;
  seatCodePreference?: string | null;
  cancellationReason?: string | null;
  source?: string;
  manageUrl?: string;
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function wrapLuxuryLayout(params: {
  eyebrow: string;
  heading: string;
  lead: string;
  detailsHtml: string;
  ctaHtml?: string;
  footnote: string;
}): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(params.heading)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F2EFE7;color:#101512;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F2EFE7;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background-color:#FAF8F4;border:1px solid #D8D1C4;">
          <tr>
            <td style="background-color:#101512;padding:26px 32px;border-bottom:2px solid #B8A68A;">
              <p style="margin:0;font-size:11px;letter-spacing:0.22em;text-transform:uppercase;color:#B8A68A;">THE ASTHETICS · COASTAL DINING CLUB</p>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              <p style="margin:0 0 8px;font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#243B30;font-weight:600;">${escapeHtml(params.eyebrow)}</p>
              <h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;font-weight:500;color:#101512;">${escapeHtml(params.heading)}</h1>
              <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#2D3532;">${escapeHtml(params.lead)}</p>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F2EFE7;border-left:3px solid #243B30;padding:18px 20px;margin-bottom:24px;">
                ${params.detailsHtml}
              </table>

              ${params.ctaHtml ?? ""}

              <p style="margin:24px 0 0;font-size:12.5px;line-height:1.6;color:#5A6460;">${escapeHtml(params.footnote)}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 32px;background-color:#F2EFE7;border-top:1px solid #DFD9CC;font-size:11.5px;color:#5A6460;">
              THE ASTHETICS · Reservations &amp; Hospitality Concierge
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function detailRow(label: string, value: string): string {
  return `<tr>
    <td style="padding:5px 0;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#5A6460;width:40%;">${escapeHtml(label)}</td>
    <td style="padding:5px 0;font-size:14px;font-weight:500;color:#141817;">${escapeHtml(value)}</td>
  </tr>`;
}

export function renderNotificationEmail(
  input: NotificationTemplateInput
): RenderedEmail {
  const partyLabel = input.guests === 1 ? "1 guest" : `${input.guests} guests`;
  const seatingLabel = `${input.date} at ${input.time} (${input.timezone})`;
  const tableLabel = `${input.tableNumber} · ${input.zoneName}`;

  const coreDetailsHtml = [
    detailRow("Reference", input.bookingReference),
    detailRow("Table", tableLabel),
    detailRow("Date & Time", seatingLabel),
    detailRow("Party", `${partyLabel} · ${input.durationMinutes} min`),
    ...(input.seatCodePreference
      ? [detailRow("Viewpoint", `${input.seatCodePreference} (full table)`)]
      : []),
  ].join("");

  const manageCtaHtml = input.manageUrl
    ? `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:8px 0 0;">
        <tr>
          <td style="background-color:#243B30;border:1px solid #B8A68A;">
            <a href="${escapeHtml(input.manageUrl)}" style="display:inline-block;padding:12px 22px;font-size:13px;letter-spacing:0.08em;text-transform:uppercase;color:#F2EFE7;text-decoration:none;font-weight:500;">
              Manage Reservation
            </a>
          </td>
        </tr>
      </table>`
    : "";

  switch (input.type) {
    case "RESERVATION_CONFIRMATION": {
      const subject = `Reservation Confirmed · ${input.bookingReference} — THE ASTHETICS`;
      const html = wrapLuxuryLayout({
        eyebrow: "RESERVATION CONFIRMED",
        heading: `We look forward to welcoming you, ${input.guestName}.`,
        lead: `Your table at THE ASTHETICS is confirmed. Please arrive a few minutes prior to your seating.`,
        detailsHtml: coreDetailsHtml,
        ctaHtml: manageCtaHtml,
        footnote:
          "Need to adjust your plans? Use the Manage Reservation link above to review your booking or request a cancellation.",
      });
      const text = [
        `THE ASTHETICS — Reservation Confirmed`,
        ``,
        `Reference: ${input.bookingReference}`,
        `Guest: ${input.guestName}`,
        `Table: ${tableLabel}`,
        `Date & Time: ${seatingLabel}`,
        `Party: ${partyLabel} (${input.durationMinutes} min)`,
        input.manageUrl ? `Manage Reservation: ${input.manageUrl}` : "",
      ]
        .filter(Boolean)
        .join("\n");
      return { subject, html, text };
    }

    case "RESERVATION_RESCHEDULED": {
      const subject = `Reservation Updated · ${input.bookingReference} — THE ASTHETICS`;
      const html = wrapLuxuryLayout({
        eyebrow: "RESERVATION RESCHEDULED",
        heading: `Your seating details have been updated.`,
        lead: `Dear ${input.guestName}, your reservation ${input.bookingReference} has been moved to the schedule below.`,
        detailsHtml: coreDetailsHtml,
        ctaHtml: manageCtaHtml,
        footnote:
          "If these updated details do not match your plans, please manage your reservation using the button above.",
      });
      const text = [
        `THE ASTHETICS — Reservation Rescheduled`,
        ``,
        `Reference: ${input.bookingReference}`,
        `Table: ${tableLabel}`,
        `New Date & Time: ${seatingLabel}`,
        `Party: ${partyLabel}`,
        input.manageUrl ? `Manage Reservation: ${input.manageUrl}` : "",
      ]
        .filter(Boolean)
        .join("\n");
      return { subject, html, text };
    }

    case "RESERVATION_CANCELLATION": {
      const subject = `Reservation Cancelled · ${input.bookingReference} — THE ASTHETICS`;
      const details =
        coreDetailsHtml +
        (input.cancellationReason
          ? detailRow("Reason", input.cancellationReason)
          : "");
      const html = wrapLuxuryLayout({
        eyebrow: "RESERVATION CANCELLED",
        heading: `Your reservation has been cancelled.`,
        lead: `Dear ${input.guestName}, your booking ${input.bookingReference} is now cancelled and the table has been released.`,
        detailsHtml: details,
        footnote:
          "We hope to welcome you to THE ASTHETICS on another evening.",
      });
      const text = [
        `THE ASTHETICS — Reservation Cancelled`,
        ``,
        `Reference: ${input.bookingReference}`,
        `Table: ${tableLabel}`,
        `Original Seating: ${seatingLabel}`,
        input.cancellationReason ? `Reason: ${input.cancellationReason}` : "",
      ]
        .filter(Boolean)
        .join("\n");
      return { subject, html, text };
    }

    case "RESERVATION_REMINDER": {
      const subject = `Upcoming Seating Reminder · ${input.bookingReference} — THE ASTHETICS`;
      const html = wrapLuxuryLayout({
        eyebrow: "UPCOMING RESERVATION",
        heading: `Your table awaits at THE ASTHETICS.`,
        lead: `Dear ${input.guestName}, this is a courtesy reminder for your upcoming reservation.`,
        detailsHtml: coreDetailsHtml,
        ctaHtml: manageCtaHtml,
        footnote:
          "If your plans have changed, please use the Manage Reservation link above so we may release the table for other guests.",
      });
      const text = [
        `THE ASTHETICS — Upcoming Reservation Reminder`,
        ``,
        `Reference: ${input.bookingReference}`,
        `Table: ${tableLabel}`,
        `Date & Time: ${seatingLabel}`,
        `Party: ${partyLabel}`,
        input.manageUrl ? `Manage Reservation: ${input.manageUrl}` : "",
      ]
        .filter(Boolean)
        .join("\n");
      return { subject, html, text };
    }

    case "STAFF_NEW_RESERVATION": {
      const subject = `New Booking (${input.source ?? "ONLINE"}) · ${input.bookingReference} · ${input.tableNumber}`;
      const details =
        coreDetailsHtml +
        detailRow("Guest", input.guestName) +
        detailRow("Source", input.source ?? "ONLINE");
      const html = wrapLuxuryLayout({
        eyebrow: "STAFF CONCIERGE ALERT",
        heading: `New reservation ${input.bookingReference} (${input.tableNumber})`,
        lead: `A new ${partyLabel} reservation has been confirmed for ${seatingLabel}.`,
        detailsHtml: details,
        footnote:
          "Review full guest contact details inside the /admin hospitality console.",
      });
      const text = [
        `THE ASTHETICS — Staff New Reservation Alert`,
        ``,
        `Reference: ${input.bookingReference}`,
        `Guest: ${input.guestName}`,
        `Table: ${tableLabel}`,
        `Date & Time: ${seatingLabel}`,
        `Party: ${partyLabel}`,
        `Source: ${input.source ?? "ONLINE"}`,
      ].join("\n");
      return { subject, html, text };
    }
  }
}
