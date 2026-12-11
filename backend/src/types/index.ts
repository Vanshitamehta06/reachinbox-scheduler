export type EmailStatus = 'scheduled' | 'processing' | 'rate_limited' | 'sent' | 'failed';

export interface User {
  id: string;
  email: string;
  name: string;
  avatar_url: string | null;
  google_id: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface SlackConnection {
  id: string;
  user_id: string;
  team_id: string | null;
  team_name: string | null;
  channel_id: string | null;
  channel_name: string | null;
  access_token: string | null;
  webhook_url: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface Sender {
  id: string;
  user_id: string;
  name: string;
  email: string;
  smtp_host: string;
  smtp_port: number;
  smtp_user: string;
  smtp_pass: string;
  is_default: boolean;
  created_at: Date;
}

export interface EmailAttachment {
  filename: string;
  contentType: string;
  size: number;
  contentBase64?: string;
}

export interface EmailRecord {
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
  attachments_json: EmailAttachment[];
  status: EmailStatus;
  scheduled_at: Date;
  sent_at: Date | null;
  delay_between_emails_ms: number;
  hourly_limit: number;
  is_starred: boolean;
  ethereal_preview_url: string | null;
  message_id: string | null;
  error_message: string | null;
  rate_limit_rescheduled_count: number;
  created_at: Date;
  updated_at: Date;
}

export interface EmailJobPayload {
  emailId: string;
  userId: string;
  senderId: string;
  delayBetweenEmailsMs: number;
  hourlyLimit: number;
  reservedHour?: number;
  reservedSlotMs?: number;
}

export interface JwtUserPayload {
  userId: string;
  email: string;
}
