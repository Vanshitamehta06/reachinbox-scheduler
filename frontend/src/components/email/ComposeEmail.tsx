import React, { useRef, useState } from 'react';
import { ArrowLeft, Paperclip, Clock, Upload, X, Plus } from 'lucide-react';
import { EmailAttachment, RecipientInput, Sender } from '../../types';
import { extractEmailsFromInput, parseEmailLeadsText } from '../../utils/csvParser';
import { Button } from '../common/Button';
import { RichTextEditor } from './RichTextEditor';
import { SendLaterPopover } from './SendLaterPopover';
import { formatDetailDateTime } from '../../utils/date';

interface ComposeEmailProps {
  senders: Sender[];
  onBack: () => void;
  onCreateSender: (name: string) => Promise<Sender>;
  onSchedule: (params: {
    senderId: string;
    recipients: RecipientInput[];
    subject: string;
    bodyHtml: string;
    bodyText: string;
    startTime?: string;
    delayBetweenEmailsSeconds: number;
    hourlyLimit: number;
    attachments: EmailAttachment[];
  }) => Promise<void>;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export const ComposeEmail: React.FC<ComposeEmailProps> = ({
  senders,
  onBack,
  onCreateSender,
  onSchedule,
  onNotify,
}) => {
  const defaultSender = senders.find((s) => s.isDefault) || senders[0];
  const [senderId, setSenderId] = useState<string>(defaultSender?.id || '');
  const [recipients, setRecipients] = useState<RecipientInput[]>([]);
  const [recipientInput, setRecipientInput] = useState('');
  const [showAllChips, setShowAllChips] = useState(false);
  const [uploadedLeadCount, setUploadedLeadCount] = useState<number | null>(null);

  const [subject, setSubject] = useState('');
  const [bodyHtml, setBodyHtml] = useState('');
  const [bodyText, setBodyText] = useState('');
  const [delaySeconds, setDelaySeconds] = useState<string>('2');
  const [hourlyLimit, setHourlyLimit] = useState<string>('50');
  const [scheduledDate, setScheduledDate] = useState<Date | null>(null);
  const [sendLaterOpen, setSendLaterOpen] = useState(false);
  const [attachments, setAttachments] = useState<EmailAttachment[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [addingSender, setAddingSender] = useState(false);

  const csvInputRef = useRef<HTMLInputElement>(null);
  const attachmentInputRef = useRef<HTMLInputElement>(null);

  const addRecipients = (incoming: RecipientInput[]) => {
    setRecipients((prev) => {
      const map = new Map<string, RecipientInput>();
      for (const r of prev) map.set(r.email.toLowerCase(), r);
      for (const r of incoming) map.set(r.email.toLowerCase(), r);
      return Array.from(map.values());
    });
  };

  const handleRecipientKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',' || e.key === 'Tab') {
      if (!recipientInput.trim()) return;
      e.preventDefault();
      const extracted = extractEmailsFromInput(recipientInput);
      if (extracted.length > 0) {
        addRecipients(extracted);
        setRecipientInput('');
      } else {
        onNotify('error', 'Please enter a valid email address');
      }
    }
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseEmailLeadsText(text);
    if (parsed.length === 0) {
      onNotify('error', 'No valid email addresses detected in uploaded file');
    } else {
      addRecipients(parsed);
      setUploadedLeadCount(parsed.length);
      onNotify('success', `${parsed.length} email address${parsed.length === 1 ? '' : 'es'} detected from ${file.name}`);
    }
    e.target.value = '';
  };

  const handleAttachmentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const loaded: EmailAttachment[] = [];
    for (const file of files.slice(0, 5)) {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      loaded.push({
        filename: file.name,
        contentType: file.type || 'application/octet-stream',
        size: file.size,
        contentBase64: btoa(binary),
      });
    }
    setAttachments((prev) => [...prev, ...loaded].slice(0, 5));
    e.target.value = '';
  };

  const handleProvisionSender = async () => {
    const label = window.prompt('Enter display name for new Ethereal sender:', 'Outreach Sender');
    if (!label) return;
    try {
      setAddingSender(true);
      const created = await onCreateSender(label);
      setSenderId(created.id);
      onNotify('success', `Provisioned Ethereal sender: ${created.email}`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to create sender');
    } finally {
      setAddingSender(false);
    }
  };

  const handleSubmit = async () => {
    // Capture any un-committed email sitting in the input box
    const pendingFromInput = recipientInput.trim() ? extractEmailsFromInput(recipientInput) : [];
    const finalRecipients = [...recipients];
    for (const r of pendingFromInput) {
      if (!finalRecipients.some((existing) => existing.email === r.email)) {
        finalRecipients.push(r);
      }
    }

    if (!senderId) {
      onNotify('error', 'Please select a sender account');
      return;
    }
    if (finalRecipients.length === 0) {
      onNotify('error', 'Add at least one recipient email or upload a CSV/text list');
      return;
    }
    if (!subject.trim()) {
      onNotify('error', 'Subject is required');
      return;
    }
    if (!bodyText.trim() && !bodyHtml.trim()) {
      onNotify('error', 'Email body cannot be empty');
      return;
    }

    const delayVal = Math.max(0, Number.parseFloat(delaySeconds) || 0);
    const hourlyVal = Math.max(1, Number.parseInt(hourlyLimit, 10) || 50);

    try {
      setSubmitting(true);
      await onSchedule({
        senderId,
        recipients: finalRecipients,
        subject: subject.trim(),
        bodyHtml: bodyHtml || `<p>${bodyText}</p>`,
        bodyText: bodyText.trim(),
        startTime: scheduledDate ? scheduledDate.toISOString() : undefined,
        delayBetweenEmailsSeconds: delayVal,
        hourlyLimit: hourlyVal,
        attachments,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const visibleChips = showAllChips ? recipients : recipients.slice(0, 3);
  const overflowCount = recipients.length - visibleChips.length;

  return (
    <div className="min-h-screen bg-white flex flex-col">
      {/* Top Header Bar */}
      <header className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-900 cursor-pointer"
            aria-label="Back to dashboard"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-lg font-semibold text-gray-900">Compose New Email</h1>
          {scheduledDate && (
            <span className="text-xs px-2.5 py-1 rounded-full bg-[#FFF1E0] text-[#EA580C] font-medium">
              Scheduled: {formatDetailDateTime(scheduledDate.toISOString())}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 relative">
          <input
            ref={attachmentInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => void handleAttachmentUpload(e)}
          />
          <button
            type="button"
            onClick={() => attachmentInputRef.current?.click()}
            className="relative p-2 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-800 cursor-pointer"
            title="Attach file"
          >
            <Paperclip className="w-4 h-4" />
            {attachments.length > 0 && (
              <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#00A63E] text-white text-[10px] font-semibold flex items-center justify-center">
                {attachments.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setSendLaterOpen((p) => !p)}
            className={`p-2 rounded-lg transition-colors cursor-pointer ${
              scheduledDate
                ? 'bg-[#E8F8EE] text-[#00A63E]'
                : 'text-gray-500 hover:bg-gray-100 hover:text-gray-800'
            }`}
            title="Schedule send time"
          >
            <Clock className="w-4 h-4" />
          </button>

          <Button
            variant="outline-green"
            pill
            onClick={() => void handleSubmit()}
            disabled={submitting}
            className="px-6 font-semibold"
          >
            {submitting ? 'Scheduling...' : scheduledDate ? 'Send Later' : 'Send'}
          </Button>

          {sendLaterOpen && (
            <SendLaterPopover
              initialDate={scheduledDate}
              onCancel={() => setSendLaterOpen(false)}
              onDone={(date) => {
                setScheduledDate(date);
                setSendLaterOpen(false);
              }}
            />
          )}
        </div>
      </header>

      {/* Main Form Container */}
      <div className="max-w-4xl w-full mx-auto px-8 py-7 space-y-5">
        {/* From Row */}
        <div className="flex items-center gap-6">
          <label className="w-16 text-sm text-gray-500 shrink-0">From</label>
          <div className="flex items-center gap-2.5 flex-wrap">
            <select
              value={senderId}
              onChange={(e) => setSenderId(e.target.value)}
              className="px-4 py-2 rounded-xl bg-[#F4F5F7] text-sm text-gray-800 font-medium border border-transparent focus:outline-none focus:ring-2 focus:ring-[#00A63E]/30"
            >
              {senders.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.email})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => void handleProvisionSender()}
              disabled={addingSender}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#00A63E] hover:underline cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {addingSender ? 'Provisioning...' : 'New Ethereal Sender'}
            </button>
          </div>
        </div>

        {/* To Row + CSV Upload */}
        <div className="flex items-start gap-6 border-b border-gray-100 pb-3">
          <label className="w-16 text-sm text-gray-500 pt-2 shrink-0">To</label>
          <div className="flex-1 flex flex-wrap items-center gap-2 min-h-[38px]">
            {visibleChips.map((r) => (
              <span
                key={r.email}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[#00A63E] bg-[#E8F8EE]/50 text-xs font-medium text-gray-800"
              >
                {r.email}
                <button
                  type="button"
                  onClick={() =>
                    setRecipients((prev) => prev.filter((item) => item.email !== r.email))
                  }
                  className="text-gray-400 hover:text-gray-700 cursor-pointer"
                  aria-label={`Remove ${r.email}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}

            {overflowCount > 0 && (
              <button
                type="button"
                onClick={() => setShowAllChips(true)}
                className="px-2.5 py-1 rounded-full border border-[#00A63E] text-xs font-semibold text-[#00A63E] bg-white hover:bg-[#E8F8EE] cursor-pointer"
              >
                +{overflowCount}
              </button>
            )}

            <input
              type="text"
              value={recipientInput}
              onChange={(e) => setRecipientInput(e.target.value)}
              onKeyDown={handleRecipientKeyDown}
              placeholder="recipient@example.com"
              className="flex-1 min-w-[200px] text-sm text-gray-800 placeholder:text-gray-400 focus:outline-none py-1"
            />
          </div>

          <div className="flex items-center gap-3 shrink-0 pt-1">
            {uploadedLeadCount !== null && (
              <span className="text-xs font-medium text-gray-500">
                {recipients.length} email{recipients.length === 1 ? '' : 's'} ready
              </span>
            )}
            <input
              ref={csvInputRef}
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              className="hidden"
              onChange={(e) => void handleCsvUpload(e)}
            />
            <button
              type="button"
              onClick={() => csvInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#00A63E] hover:text-[#009036] cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              Upload List
            </button>
          </div>
        </div>

        {/* Subject Row */}
        <div className="flex items-center gap-6 border-b border-gray-100 pb-3">
          <label className="w-16 text-sm text-gray-500 shrink-0">Subject</label>
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Subject"
            className="flex-1 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none"
          />
        </div>

        {/* Delay & Hourly Limit Row */}
        <div className="flex items-center gap-8 flex-wrap pt-1">
          <div className="flex items-center gap-3">
            <label className="text-sm text-gray-700 font-medium">Delay between 2 emails (sec)</label>
            <input
              type="number"
              min={0}
              max={3600}
              value={delaySeconds}
              onChange={(e) => setDelaySeconds(e.target.value)}
              placeholder="00"
              className="w-16 px-2.5 py-1.5 text-center rounded-lg border border-gray-200 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-[#00A63E]/30"
            />
          </div>

          <div className="flex items-center gap-3">
            <label className="text-sm text-gray-700 font-medium">Hourly Limit</label>
            <input
              type="number"
              min={1}
              max={10000}
              value={hourlyLimit}
              onChange={(e) => setHourlyLimit(e.target.value)}
              placeholder="00"
              className="w-20 px-2.5 py-1.5 text-center rounded-lg border border-gray-200 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-[#00A63E]/30"
            />
          </div>
        </div>

        {/* Rich Text Editor */}
        <RichTextEditor
          onChange={(html, text) => {
            setBodyHtml(html);
            setBodyText(text);
          }}
        />

        {/* Attachment Chips */}
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {attachments.map((att, idx) => (
              <div
                key={`${att.filename}-${idx}`}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-gray-200 bg-gray-50 text-xs text-gray-700"
              >
                <span className="truncate max-w-[180px]">{att.filename}</span>
                <button
                  type="button"
                  onClick={() =>
                    setAttachments((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="text-gray-400 hover:text-red-500 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
