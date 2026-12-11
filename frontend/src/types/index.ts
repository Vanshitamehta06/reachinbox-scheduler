export type EmailStatus = 'scheduled' | 'processing' | 'rate_limited' | 'sent' | 'failed';

export interface User {
  id: string;
  email: string;
  name: string;
  avatar_url: string | null;
  google_id: string | null;
}

export interface SlackStatus {
  connected: boolean;
  configured: boolean;
  teamName?: string | null;
  channelName?: string | null;
}

export interface Sender {
  id: string;
  name: string;
  email: string;
  smtpHost: string;
  smtpPort: number;
  isDefault: boolean;
  createdAt: string;
}

export interface EmailAttachment {
  filename: string;
  contentType: string;
  size: number;
  contentBase64?: string;
}

export interface EmailItem {
  id: string;
  campaign_id: string;
  user_id: string;
  sender_id: string;
  sender_email: string;
  sender_name: string;
  recipient_email: string;
  recipient_name: string | null;
  subject: string;
  body_html: string;
  body_text: string;
  attachments_json?: EmailAttachment[];
  status: EmailStatus;
  scheduled_at: string;
  sent_at: string | null;
  delay_between_emails_ms: number;
  hourly_limit: number;
  is_starred: boolean;
  ethereal_preview_url: string | null;
  message_id: string | null;
  error_message: string | null;
  rate_limit_rescheduled_count: number;
  created_at: string;
  updated_at: string;
}

export interface EmailCounts {
  scheduled: number;
  sent: number;
}

export interface RecipientInput {
  email: string;
  name?: string;
}

export interface ScheduleEmailRequest {
  senderId: string;
  recipients: RecipientInput[];
  subject: string;
  bodyHtml: string;
  bodyText: string;
  startTime?: string;
  delayBetweenEmailsSeconds?: number;
  hourlyLimit?: number;
  attachments?: EmailAttachment[];
}
