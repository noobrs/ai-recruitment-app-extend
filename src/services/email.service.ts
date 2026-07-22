import 'server-only';

import nodemailer from 'nodemailer';
import { serverConfig } from '@/config/server';

/**
 * Email configuration interface
 */
export interface EmailConfig {
    to: string | string[];
    subject: string;
    html: string;
    text?: string;
}

function getEmailErrorCode(error: unknown): string | undefined {
    if (!error || typeof error !== 'object' || !('code' in error)) {
        return undefined;
    }

    return typeof error.code === 'string' ? error.code : undefined;
}

function logEmailFailure(context: string, error: unknown) {
    const code = getEmailErrorCode(error);
    console.error(code ? `${context} (${code})` : context);
}

/**
 * Create a reusable transporter for sending emails via Gmail
 */
function createTransporter() {
    // Use explicit SMTP settings with port 587 (TLS) which is more reliable than port 465 (SSL)
    // and works better with firewalls and network restrictions
    return nodemailer.createTransport({
        host: 'smtp.gmail.com',
        port: 587,
        secure: false, // Use STARTTLS
        requireTLS: true,
        auth: {
            user: serverConfig.gmailUsername,
            pass: serverConfig.gmailAppPassword,
        },
        // Connection timeout (30 seconds)
        connectionTimeout: 30000,
        // Socket timeout (30 seconds)
        socketTimeout: 30000,
        // SMTP traffic can contain applicant email metadata; keep protocol logs disabled.
        debug: false,
    });
}

/**
 * Send an email using Gmail
 * @param config - Email configuration object
 * @returns Promise with the result of sending the email
 */
export async function sendEmail(config: EmailConfig): Promise<{ success: boolean; messageId?: string; error?: string }> {
    try {
        const transporter = createTransporter();

        const mailOptions = {
            from: `AI Recruitment Platform <${serverConfig.gmailUsername}>`,
            to: Array.isArray(config.to) ? config.to.join(', ') : config.to,
            subject: config.subject,
            html: config.html,
            text: config.text || config.html.replace(/<[^>]*>/g, ''), // Fallback to stripped HTML if no text provided
        };

        const info = await transporter.sendMail(mailOptions);

        console.info('Email sent successfully');
        return {
            success: true,
            messageId: info.messageId,
        };
    } catch (error) {
        logEmailFailure('Email delivery failed', error);
        
        return {
            success: false,
            error: 'Email delivery failed.',
        };
    }
}

/**
 * Verify email configuration
 * @returns Promise with verification result
 */
export async function verifyEmailConfig(): Promise<{ success: boolean; error?: string }> {
    try {
        const transporter = createTransporter();
        await transporter.verify();
        return { success: true };
    } catch (error) {
        logEmailFailure('Email configuration verification failed', error);
        return {
            success: false,
            error: 'Email configuration verification failed.',
        };
    }
}
