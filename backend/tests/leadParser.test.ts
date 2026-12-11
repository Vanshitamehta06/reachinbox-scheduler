import test from 'node:test';
import assert from 'node:assert/strict';

// Verify lead CSV extraction logic matches frontend parser rules
const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

function parseLeads(content: string): Array<{ email: string; name?: string }> {
  const lines = content.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const seen = new Set<string>();
  const recipients: Array<{ email: string; name?: string }> = [];

  for (const line of lines) {
    if (/^(email|e-mail|name|first_name|recipient)/i.test(line) && !line.includes('@')) {
      continue;
    }
    const matches = line.match(EMAIL_REGEX);
    if (!matches) continue;
    const parts = line.split(/[,;\t]/).map((p) => p.replace(/^["']|["']$/g, '').trim());
    let candidateName: string | undefined;
    if (matches.length === 1 && parts.length >= 2) {
      const nonEmail = parts.find((p) => p && !p.includes('@'));
      if (nonEmail) candidateName = nonEmail;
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

test('CSV and text lead parser extracts unique valid emails and optional names', () => {
  const csv = `name,email
John Smith,John.Smith@Example.com
"Olive Brown",olive@reachinbox.ai
invalid-line
John Smith,john.smith@example.com
plain@domain.io`;

  const parsed = parseLeads(csv);
  assert.equal(parsed.length, 3);
  assert.deepEqual(parsed[0], { email: 'john.smith@example.com', name: 'John Smith' });
  assert.deepEqual(parsed[1], { email: 'olive@reachinbox.ai', name: 'Olive Brown' });
  assert.deepEqual(parsed[2], { email: 'plain@domain.io', name: undefined });
});
