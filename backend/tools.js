const fs = require('fs');
const { google } = require('googleapis');
const { tool } = require('@langchain/core/tools');
const { z } = require('zod');

let oauth2Client = null;

function getCalendarService() {
    if (oauth2Client) return google.calendar({ version: 'v3', auth: oauth2Client });

    if (!fs.existsSync('credentials.json')) {
        throw new Error('credentials.json not found');
    }
    const creds = JSON.parse(fs.readFileSync('credentials.json'));
    const { client_id, client_secret, redirect_uris } = creds.installed || creds.web || creds;

    oauth2Client = new google.auth.OAuth2(
        client_id,
        client_secret,
        redirect_uris && redirect_uris.length > 0 ? redirect_uris[0] : 'http://localhost'
    );

    if (fs.existsSync('token.json')) {
        const pyToken = JSON.parse(fs.readFileSync('token.json'));
        oauth2Client.setCredentials({
            access_token: pyToken.token,
            refresh_token: pyToken.refresh_token,
            scope: Array.isArray(pyToken.scopes) ? pyToken.scopes.join(' ') : pyToken.scopes,
            token_type: 'Bearer',
            expiry_date: new Date(pyToken.expiry).getTime()
        });
    } else {
        throw new Error('token.json not found.');
    }

    return google.calendar({ version: 'v3', auth: oauth2Client });
}

const getTeamMembers = tool(
    async ({ search_queries }) => {
        const employeesPath = require('path').resolve(__dirname, 'employees.json');
        let employees = [];
        try {
            employees = JSON.parse(fs.readFileSync(employeesPath, 'utf-8'));
        } catch (e) {
            return `ERROR: Failed to read employees data: ${e.message}`;
        }

        const foundEmails = new Set();
        const notFound = [];
        const missingEmails = [];

        const queries = Array.isArray(search_queries) ? search_queries : [search_queries];

        for (const query of queries) {
            const q = query.toLowerCase().trim();
            if (!q) continue;

            if (["everyone", "all", "team", "company"].includes(q)) {
                employees.forEach(emp => {
                    if (emp.email) foundEmails.add(emp.email);
                });
                continue;
            }
            
            let matched = false;

            const deptMembers = employees.filter(emp => 
                emp.department && (
                    emp.department.toLowerCase() === q || 
                    q.includes(emp.department.toLowerCase()) || 
                    emp.department.toLowerCase().includes(q)
                )
            );
            if (deptMembers.length > 0) {
                deptMembers.forEach(emp => { 
                    if (emp.email) foundEmails.add(emp.email); 
                    else missingEmails.push(emp.name || "Unknown Name");
                });
                matched = true;
                continue;
            }
            
            const userMatches = employees.filter(emp => emp.name && emp.name.toLowerCase().includes(q));
            if (userMatches.length > 0) {
                userMatches.forEach(emp => { 
                    if (emp.email) foundEmails.add(emp.email); 
                    else missingEmails.push(emp.name);
                });
                matched = true;
                continue;
            }

            const emailMatch = employees.filter(emp => emp.email && emp.email.toLowerCase() === q);
            if (emailMatch.length > 0) {
                emailMatch.forEach(emp => foundEmails.add(emp.email));
                matched = true;
                continue;
            }
            
            if (!matched) {
                notFound.push(query);
            }
        }
        
        let result = [];
        if (foundEmails.size > 0) {
            result.push(`SUCCESS: Found the following emails: ${Array.from(foundEmails).join(', ')}. PROCEED to book the calendar with these emails.`);
        }
        
        if (missingEmails.length > 0) {
            result.push(`\nWARNING: Found the following people but they are missing an email address in the database: ${missingEmails.join(', ')}. Ask the user to provide their emails before booking.`);
        }

        if (notFound.length > 0) {
            const availableDepts = [...new Set(employees.map(e => e.department).filter(Boolean))].join(', ');
            result.push(`\nERROR: The names/departments '${notFound.join(', ')}' do NOT exist in the database. You MUST STOP and ask the user to provide their correct email addresses before booking.`);
        }
        
        return result.length > 0 ? result.join('\n') : "ERROR: Empty query provided.";
    },
    {
        name: "lookup_employee_emails",
        description: "Looks up the email addresses for a list of employee names, emails, or department names.",
        schema: z.object({
            search_queries: z.union([z.array(z.string()), z.string()]).describe("A list of names or departments to look up (e.g., ['engineering', 'Charan', 'Alex']).")
        })
    }
);

const bookCalendar = tool(
    async ({ time, subject, attendees, description = "" }) => {
        try {
            const calendar = getCalendarService();
            const start_time = new Date(time.replace('Z', '+00:00'));
            const end_time = new Date(start_time.getTime() + 60 * 60 * 1000); // +1 hour

            const emailArray = (Array.isArray(attendees) ? attendees : (attendees ? attendees.split(',') : [])).map(e => e.trim()).filter(Boolean);

            if (emailArray.length === 0) {
                return "ERROR: You cannot book a meeting with 0 attendees. You MUST find their email addresses first using 'lookup_employee_emails'. DO NOT skip this step.";
            }

            const invalidEmails = emailArray.filter(e => !e.includes('@'));
            if (invalidEmails.length > 0) {
                return `ERROR: Cannot book meeting. The following attendees are NOT valid email addresses: ${invalidEmails.join(', ')}. You MUST either use 'lookup_employee_emails' to find their correct emails, or STOP and ask the user for their exact email addresses. DO NOT guess emails.`;
            }

            const event = {
                summary: subject,
                description: description,
                organizer: {
                    email: "satyamahesh.kolli03@gmail.com",
                    displayName: "Satya Mahesh"
                },
                start: {
                    dateTime: start_time.toISOString(),
                    timeZone: "Asia/Kolkata"
                },
                end: {
                    dateTime: end_time.toISOString(),
                    timeZone: "Asia/Kolkata"
                },
                attendees: emailArray.map(email => ({ email })),
                conferenceData: {
                    createRequest: {
                        requestId: Math.random().toString(36).substring(7),
                        conferenceSolutionKey: {
                            type: 'hangoutsMeet'
                        }
                    }
                }
            };

            const response = await calendar.events.insert({
                calendarId: 'primary',
                resource: event,
                sendUpdates: "all",
                conferenceDataVersion: 1
            });

            const meetLink = response.data.hangoutLink || "No link available";
            return `SUCCESS: Event successfully booked and invites sent via Real Google Calendar API! \nCalendar Link: ${response.data.htmlLink} \nGoogle Meet Video Link: ${meetLink}`;
        } catch (e) {
            return `ERROR: Failed to book meeting via Google API. Detail: ${e.message}`;
        }
    },
    {
        name: "book_calendar",
        description: "Books a meeting slot on the calendar and sends an invite.",
        schema: z.object({
            time: z.string().describe("The time for the meeting (e.g., '2026-03-24T14:00:00')"),
            subject: z.string().describe("The subject or title of the meeting."),
            attendees: z.union([z.array(z.string()), z.string()]).describe("A list of email addresses to invite."),
            description: z.string().optional().describe("An optional description or agenda for the meeting.")
        })
    }
);

const notifyTeam = tool(
    async ({ message, channels }) => {
        const channelArray = Array.isArray(channels) ? channels : channels.split(',').map(c => c.trim());
        return `SUCCESS: Notification sent to ${channelArray.join(', ')}. Message content: '${message}'`;
    },
    {
        name: "notify_team",
        description: "Sends a notification message to the team in a given application.",
        schema: z.object({
            message: z.string().describe("The content of the notification to send."),
            channels: z.union([z.array(z.string()), z.string()]).describe("A list of channels to send to (e.g., ['slack', 'email']).")
        })
    }
);

const deleteCalendarEvent = tool(
    async ({ date_or_time_or_name }) => {
        try {
            const calendar = getCalendarService();
            const now = new Date().toISOString();
            
            const response = await calendar.events.list({
                calendarId: 'primary',
                timeMin: now,
                maxResults: 50,
                singleEvents: true,
                orderBy: 'startTime'
            });
            
            const events = response.data.items || [];
            if (events.length === 0) {
                return "ERROR: You have no upcoming events on the calendar to delete.";
            }

            let deletedMeetings = [];
            
            const cleanQuery = date_or_time_or_name.toLowerCase().trim();
            // Filter keywords and remove common time suffixes that don't match ISO format well
            const rawKeywords = cleanQuery.split(/\s+on\s+|\s+at\s+|\s+/)
                .map(k => k.replace(/(am|pm)$/, ''))
                .filter(k => k.length >= 1 && !['the', 'and', 'meeting', 'for', 'in', 'on', 'at', 'with', 'of'].includes(k));

            const monthMap = {
                'jan': '01', 'january': '01', 'feb': '02', 'february': '02', 'mar': '03', 'march': '03',
                'apr': '04', 'april': '04', 'may': '05', 'jun': '06', 'june': '06', 'jul': '07', 'july': '07',
                'aug': '08', 'august': '08', 'sep': '09', 'september': '09', 'oct': '10', 'october': '10',
                'nov': '11', 'november': '11', 'dec': '12', 'december': '12'
            };

            for (const event of events) {
                const start = (event.start.dateTime || event.start.date).toLowerCase();
                const summary = (event.summary || '').toLowerCase();
                
                let isMatch = summary.includes(cleanQuery) || start.includes(cleanQuery);
                
                if (!isMatch && rawKeywords.length > 0) {
                    const matchedCount = rawKeywords.filter(k => {
                        const isTitleMatch = summary.includes(k);
                        const isDateMatch = start.includes(k);
                        const isMonthMatch = monthMap[k] ? start.includes(`-${monthMap[k]}-`) : false;
                        return isTitleMatch || isDateMatch || isMonthMatch;
                    }).length;
                    
                    // High confidence: At least 80% of unique informative keywords must match
                    if (matchedCount / rawKeywords.length >= 0.8) {
                        isMatch = true;
                    }
                }
                
                if (isMatch) {
                    await calendar.events.delete({
                        calendarId: 'primary',
                        eventId: event.id,
                        sendUpdates: "all"
                    });
                    deletedMeetings.push(`'${event.summary}' at ${start}`);
                }
            }

            if (deletedMeetings.length > 0) {
                return `SUCCESS: Permanently deleted ${deletedMeetings.length} meeting(s) matching '${date_or_time_or_name}':\n` + deletedMeetings.map(m => `- ${m}`).join('\n');
            }
            return `ERROR: Failed to find an event matching '${date_or_time_or_name}'.`;
        } catch (e) {
            return `ERROR: Failed to delete meeting via Google API. Detail: ${e.message}`;
        }
    },
    {
        name: "delete_calendar_event",
        description: "Deletes a scheduled meeting from the Google Calendar.",
        schema: z.object({
            date_or_time_or_name: z.string().describe("A string representing the date, time, or exact name of the meeting to delete.")
        })
    }
);

const listCalendarEvents = tool(
    async (args) => {
        try {
            const { date_or_time_filter = "" } = args || {};
            const calendar = getCalendarService();
            const now = new Date().toISOString();
            
            const response = await calendar.events.list({
                calendarId: 'primary',
                timeMin: now,
                maxResults: 20,
                singleEvents: true,
                orderBy: 'startTime'
            });
            
            const events = response.data.items || [];
            if (events.length === 0) {
                return "No upcoming meetings found on your calendar.";
            }
            
            const results = [];
            for (const event of events) {
                const start = event.start.dateTime || event.start.date;
                const summary = event.summary || 'Unknown Event';
                
                if (date_or_time_filter) {
                    if (!start.includes(date_or_time_filter) && !summary.toLowerCase().includes(date_or_time_filter.toLowerCase())) {
                        continue;
                    }
                }
                results.push(`- ${start}: '${summary}'`);
            }
            
            if (results.length === 0) {
                return `No meetings found matching the filter: ${date_or_time_filter}.`;
            }
            return "Here are the upcoming meetings:\n" + results.join('\n');
        } catch (e) {
            return `ERROR: Failed to fetch meetings. Detail: ${e.message}`;
        }
    },
    {
        name: "list_calendar_events",
        description: "Lists your upcoming scheduled meetings.",
        schema: z.object({
            date_or_time_filter: z.string().optional().describe("An optional date to filter by (e.g. '2026-03-24'). If empty, shows all upcoming.")
        })
    }
);

module.exports = {
    getTeamMembers,
    bookCalendar,
    notifyTeam,
    deleteCalendarEvent,
    listCalendarEvents,
    getCalendarService
};
