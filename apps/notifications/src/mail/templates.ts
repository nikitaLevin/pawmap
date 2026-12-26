import {
  EMAIL_VERIFICATION_TTL_H,
  type EmailJob,
  PASSWORD_RESET_TTL_MIN,
} from '@pawmap/shared-types';

export interface RenderedEmail {
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

/** Paragraphs before the link, the link, paragraphs after it. */
interface Layout {
  readonly before: readonly string[];
  readonly link?: { readonly url: string; readonly label: string };
  readonly after: readonly string[];
}

const HTML_ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character] ?? character);
}

function paragraph(text: string): string {
  return `<p>${escapeHtml(text)}</p>`;
}

/** Plain text with a minimal HTML twin; every piece of text in the HTML is escaped. */
function render(subject: string, { before, link, after }: Layout): RenderedEmail {
  const text = [...before, ...(link === undefined ? [] : [link.url]), ...after].join('\n\n');
  const anchor =
    link === undefined
      ? []
      : [`<p><a href="${escapeHtml(link.url)}">${escapeHtml(link.label)}</a></p>`];
  const html = [...before.map(paragraph), ...anchor, ...after.map(paragraph)].join('\n');
  return { subject, text, html };
}

/**
 * The three MVP emails (PLAN §3.3). Subjects are fixed strings, so no user input reaches a mail
 * header.
 */
export function renderEmail(job: EmailJob): RenderedEmail {
  switch (job.name) {
    case 'email.verify':
      return render('Confirm your email for pawmap', {
        before: [
          `Hi ${job.data.displayName},`,
          'Confirm your email address to start meeting other dog owners on pawmap:',
        ],
        link: { url: job.data.url, label: 'Confirm my email' },
        after: [
          `The link works for ${String(EMAIL_VERIFICATION_TTL_H)} hours. If you did not sign up, ignore this email.`,
        ],
      });
    case 'email.password-reset':
      return render('Reset your pawmap password', {
        before: [
          'Someone asked to reset the password of your pawmap account. Choose a new one here:',
        ],
        link: { url: job.data.url, label: 'Choose a new password' },
        after: [
          `The link works for ${String(PASSWORD_RESET_TTL_MIN)} minutes and only once. If you did not ask for this, ignore this email; your password stays as it is.`,
        ],
      });
    case 'email.password-changed':
      return render('Your pawmap password was changed', {
        before: [
          'The password of your pawmap account was just changed, and every device was signed out.',
          'If this was not you, use "Forgot password?" on the sign-in page now to take the account back.',
        ],
        after: [],
      });
  }
}
