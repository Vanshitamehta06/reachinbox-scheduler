import { RecipientInput } from '../types';

const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

/**
 * Parses a CSV or plain-text file containing email leads.
 * Extracts unique valid email addresses and optional recipient names when structured as "name,email".
 */
export function parseEmailLeadsText(content: string): RecipientInput[] {
  const lines = content.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const seen = new Set<string>();
  const recipients: RecipientInput[] = [];

  for (const line of lines) {
    // Skip common CSV header rows
    if (/^(email|e-mail|name|first_name|recipient)/i.test(line) && !line.includes('@')) {
      continue;
    }

    const matches = line.match(EMAIL_REGEX);
    if (!matches) continue;

    // Check if CSV row has a name column next to a single email
    const parts = line.split(/[,;\t]/).map((p) => p.replace(/^["']|["']$/g, '').trim());
    let candidateName: string | undefined;
    if (matches.length === 1 && parts.length >= 2) {
      const nonEmailPart = parts.find((p) => p && !p.includes('@'));
      if (nonEmailPart) {
        candidateName = nonEmailPart;
      }
    }

    for (const rawEmail of matches) {
      const email = rawEmail.toLowerCase();
      if (!seen.has(email)) {
        seen.add(email);
        recipients.push({ email, name: candidateName });
      }
    }
  }

  return recipients;
}

export function extractEmailsFromInput(raw: string): RecipientInput[] {
  const matches = raw.match(EMAIL_REGEX) || [];
  const seen = new Set<string>();
  const results: RecipientInput[] = [];
  for (const m of matches) {
    const email = m.toLowerCase();
    if (!seen.has(email)) {
      seen.add(email);
      results.push({ email });
    }
  }
  return results;
}
