const KAYA_HOSTNAME = 'kaya.cse.kiit.ac.in';
const KAYA_LOGIN_URL = `https://${KAYA_HOSTNAME}/login/`;

export type KayaSyncErrorCode = 'NETWORK' | 'AUTH' | 'FORMAT';

export function isKayaUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname.toLowerCase() === KAYA_HOSTNAME;
  } catch {
    return false;
  }
}

function assertKayaResponse(response: Response) {
  // response.url is the final URL after redirects. Keep all traffic on Kaya so
  // credentials and session data can never be forwarded to another host.
  if (response.url && !isKayaUrl(response.url)) {
    throw new KayaSyncError('NETWORK', 'Kaya redirected to an unexpected address. Sync stopped for your safety.');
  }
}

export class KayaSyncError extends Error {
  code: KayaSyncErrorCode;

  constructor(code: KayaSyncErrorCode, message: string) {
    super(message);
    this.name = 'KayaSyncError';
    this.code = code;
  }
}

type SupportStaff = {
  role: string;
  name: string;
  code: string;
  mobile: string;
  group: string;
};

export type KayaClass = {
  course: string;
  course_name: string;
  section: string;
  faculty: string;
  faculty_code: string;
  faculty_mobile: string;
  day: string;
  time: string;
  room: string;
  type: string;
  support_staff: SupportStaff[];
};

export type KayaTimetableData = {
  last_updated: string;
  student_name: string;
  email: string;
  roll_number: string;
  section: string;
  semester: string;
  academic_session: string;
  year: string;
  term: string;
  timetable_published: string;
  holidays: Record<string, unknown>[];
  classes: KayaClass[];
};

function decodeHtml(value: string) {
  return value
    .replace(/&quot;/gi, '"')
    .replace(/&#x27;|&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_, code: string) => String.fromCharCode(parseInt(code, 16)));
}

function stripTags(value: string) {
  return decodeHtml(value
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' '))
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim();
}

function attribute(tag: string, name: string) {
  const match = tag.match(new RegExp(`\\b${name}\\s*=\\s*(["'])([\\s\\S]*?)\\1`, 'i'));
  return match ? decodeHtml(match[2]) : '';
}

function textLines(value: string) {
  return stripTags(value)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function parseSupportStaff(raw: string): SupportStaff[] {
  if (!raw.trim().startsWith('[')) return [];
  try {
    const items = JSON.parse(raw) as Record<string, string>[];
    return items.map((staff) => ({
      role: staff.role_label || '',
      name: (staff.name || '').replace(/\s+/g, ' ').trim(),
      code: staff.code || '',
      mobile: staff.mobile || '',
      group: staff.responsibility_label || '',
    }));
  } catch {
    return [];
  }
}

function parseStudentProfile(html: string) {
  const profile = {
    student_name: '',
    email: '',
    roll_number: '',
    section: '',
    semester: '',
    academic_session: '',
    year: '',
    term: '',
    timetable_published: '',
  };

  const headerMatch = html.match(/<[^>]*class=["'][^"']*user-header[^"']*["'][\s\S]*?<p\b[^>]*>([\s\S]*?)<\/p>/i);
  const headerLines = headerMatch ? textLines(headerMatch[1]) : [];
  if (headerLines.length > 0) profile.student_name = headerLines[0];
  for (const line of headerLines.slice(1)) {
    if (line.includes('@')) profile.email = line;
    const rollMatch = line.match(/Roll:\s*(\S+)/i);
    if (rollMatch) profile.roll_number = rollMatch[1].trim();
  }

  if (!profile.roll_number) {
    const toggleMatch = html.match(/class=["'][^"']*dropdown-toggle[^"']*["'][\s\S]*?<span\b[^>]*>([\s\S]*?)<\/span>/i);
    if (toggleMatch) profile.roll_number = stripTags(toggleMatch[1]);
  }

  const pageText = stripTags(html);
  const sectionMatch = pageText.match(/Current:\s*([A-Z0-9-]+)/i);
  if (sectionMatch) profile.section = sectionMatch[1].trim();
  const semesterMatch = pageText.match(/Semester:\s*(\d+)/i);
  if (semesterMatch) profile.semester = semesterMatch[1].trim();
  const sessionMatch = pageText.match(/(\d{4}\s+(?:Spring|Autumn|Summer|Winter))/i);
  if (sessionMatch) {
    profile.academic_session = sessionMatch[1].replace(/\s+/g, ' ').trim();
    const [year, ...term] = profile.academic_session.split(' ');
    profile.year = year;
    profile.term = term.join(' ');
  }
  const publishedMatch = pageText.match(/Published\s+([0-9]{1,2}\s+[A-Za-z]+,\s+[0-9]{1,2}:[0-9]{2}\s*[AP]M)/i);
  if (publishedMatch) profile.timetable_published = publishedMatch[1].replace(/\s+/g, ' ').trim();
  return profile;
}

function parseHolidays(html: string) {
  const holidays: Record<string, unknown>[] = [];
  const scripts = html.match(/<script\b[\s\S]*?<\/script>/gi) ?? [];
  for (const script of scripts) {
    if (!/holiday/i.test(script)) continue;
    const match = script.match(/(?:holidays|holiday_list)\s*=\s*(\[[\s\S]*?\])/i);
    if (!match) continue;
    try {
      const value = JSON.parse(decodeHtml(match[1]));
      if (Array.isArray(value)) holidays.push(...value.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object'));
    } catch {
      // Kaya may include JavaScript that is not valid JSON; ignore it.
    }
  }
  return holidays;
}

export function parseDashboard(html: string): KayaTimetableData {
  const profile = parseStudentProfile(html);
  const classes: KayaClass[] = [];
  const buttonMatches = html.match(/<button\b[^>]*data-dashboard-tt-chip[^>]*>/gi) ?? [];

  for (const button of buttonMatches) {
    classes.push({
      course: attribute(button, 'data-course'),
      course_name: attribute(button, 'data-course-name'),
      section: attribute(button, 'data-section-short') || attribute(button, 'data-section'),
      faculty: attribute(button, 'data-faculty'),
      faculty_code: attribute(button, 'data-faculty-code'),
      faculty_mobile: attribute(button, 'data-faculty-mobile'),
      day: attribute(button, 'data-day'),
      time: attribute(button, 'data-time'),
      room: attribute(button, 'data-full-room') || attribute(button, 'data-room'),
      type: attribute(button, 'data-type'),
      support_staff: parseSupportStaff(attribute(button, 'data-support-staff-json')),
    });
  }

  if (classes.length === 0) throw new Error('No timetable entries found. Kaya may have changed its page or the login failed.');
  classes.sort((a, b) => a.time.localeCompare(b.time));
  return {
    ...profile,
    last_updated: new Date().toISOString(),
    holidays: parseHolidays(html),
    classes,
  };
}

function formEncode(values: Record<string, string>) {
  return Object.entries(values)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&');
}

export async function syncKaya(username: string, password: string): Promise<KayaTimetableData> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);

  try {
    let loginResponse: Response;
    try {
      loginResponse = await fetch(KAYA_LOGIN_URL, {
        method: 'GET',
        credentials: 'include',
        headers: { Accept: 'text/html' },
        signal: controller.signal,
      });
    } catch {
      throw new KayaSyncError('NETWORK', 'Kaya could not be reached. Check your internet connection and try again.');
    }
    if (!loginResponse.ok) throw new KayaSyncError('NETWORK', 'Kaya is unavailable right now. Try again later.');
    assertKayaResponse(loginResponse);

    const loginHtml = await loginResponse.text();
    const csrfMatch = loginHtml.match(/name=["']csrfmiddlewaretoken["'][^>]*value=["']([^"']+)["']/i)
      ?? loginHtml.match(/value=["']([^"']+)["'][^>]*name=["']csrfmiddlewaretoken["']/i);
    if (!csrfMatch) throw new KayaSyncError('FORMAT', 'Kaya’s login page has changed. The timetable could not be read.');

    let response: Response;
    try {
      response = await fetch(KAYA_LOGIN_URL, {
        method: 'POST',
        credentials: 'include',
        headers: {
          Accept: 'text/html',
          'Content-Type': 'application/x-www-form-urlencoded',
          Referer: KAYA_LOGIN_URL,
        },
        body: formEncode({ csrfmiddlewaretoken: decodeHtml(csrfMatch[1]), username, password }),
        signal: controller.signal,
      });
    } catch {
      throw new KayaSyncError('NETWORK', 'Kaya could not be reached. Check your internet connection and try again.');
    }
    if (!response.ok) throw new KayaSyncError('NETWORK', 'Kaya is unavailable right now. Try again later.');
    assertKayaResponse(response);

    const dashboardHtml = await response.text();
    if (/name=["']password["']|id=["']password["']|login form/i.test(dashboardHtml) && !/data-dashboard-tt-chip/i.test(dashboardHtml)) {
      throw new KayaSyncError('AUTH', 'Your Kaya session needs attention. Please sign in again.');
    }
    if (/invalid|incorrect|login failed/i.test(stripTags(dashboardHtml)) && !/data-dashboard-tt-chip/i.test(dashboardHtml)) {
      throw new KayaSyncError('AUTH', 'Login failed. Check your Kaya username and password.');
    }
    try {
      return parseDashboard(dashboardHtml);
    } catch (error) {
      if (error instanceof KayaSyncError) throw error;
      throw new KayaSyncError('FORMAT', 'Kaya’s timetable format changed. The timetable could not be read.');
    }
  } finally {
    clearTimeout(timeout);
  }
}
