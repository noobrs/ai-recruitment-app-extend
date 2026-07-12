import nodemailer from 'nodemailer';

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
    const gmailUsername = process.env.GMAIL_USERNAME;
    const gmailAppPassword = process.env.GMAIL_APP_PASSWORD;

    if (!gmailUsername || !gmailAppPassword) {
        throw new Error('Gmail credentials are not configured. Please set GMAIL_USERNAME and GMAIL_APP_PASSWORD in .env.local');
    }

    // Use explicit SMTP settings with port 587 (TLS) which is more reliable than port 465 (SSL)
    // and works better with firewalls and network restrictions
    return nodemailer.createTransport({
        host: 'smtp.gmail.com',
        port: 587,
        secure: false, // Use STARTTLS
        auth: {
            user: gmailUsername,
            pass: gmailAppPassword,
        },
        // Connection timeout (30 seconds)
        connectionTimeout: 30000,
        // Socket timeout (30 seconds)
        socketTimeout: 30000,
        // Enable debug output
        debug: process.env.NODE_ENV === 'development',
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
            from: `AI Recruitment Platform <${process.env.GMAIL_USERNAME}>`,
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
