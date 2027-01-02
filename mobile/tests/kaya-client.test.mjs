import assert from 'node:assert/strict';
import test from 'node:test';

import { KayaSyncError, parseDashboard, syncKaya } from '../src/features/timetable/kaya-client.ts';

const LOGIN_URL = 'https://kaya.cse.kiit.ac.in/login/';

const LOGIN_HTML = `
  <form method="post">
    <input type="hidden" name="csrfmiddlewaretoken" value="csrf-token-123">
  </form>
`;

const DASHBOARD_HTML = `
  <div class="user-header">
    <p>Ada Lovelace<br>ada@example.com<br>Roll: 12345678</p>
  </div>
  <div>Current: CS53</div>
  <div>Semester: 6</div>
  <div>2027 Spring</div>
  <div>Published 14 Dec, 12:44 PM</div>
  <button data-dashboard-tt-chip
    data-course="CC"
    data-course-name="Cloud &amp; Computing"
    data-section-short="S6-CC8"
    data-faculty="Dr. Patra"
    data-faculty-code="104524"
    data-faculty-mobile="555-0101"
    data-day="Monday"
    data-time="P2 | 09:00-10:00"
    data-full-room="C25-A108"
    data-type="PE"
    data-support-staff-json='[{&quot;role_label&quot;:&quot;TA&quot;,&quot;name&quot;:&quot;Alex &amp; Co&quot;,&quot;code&quot;:&quot;T1&quot;,&quot;mobile&quot;:&quot;555-0100&quot;,&quot;responsibility_label&quot;:&quot;Lab&quot;}]'>
  </button>
  <button data-dashboard-tt-chip
    data-course="OS"
    data-course-name="Operating Systems"
    data-section-short="S6-OS1"
    data-faculty="Dr. Smith"
    data-faculty-code="1"
    data-faculty-mobile=""
    data-day="Tuesday"
    data-time="P1 | 08:00-09:00"
    data-room="B201"
    data-type="TH"
    data-support-staff-json="[]">
  </button>
`;

function mockResponse({ html = '', url = LOGIN_URL, ok = true } = {}) {
  return { ok, url, text: async () => html };
}

test('parseDashboard extracts profile, classes and staff', () => {
  const data = parseDashboard(DASHBOARD_HTML);

  assert.equal(data.student_name, 'Ada Lovelace');
  assert.equal(data.email, 'ada@example.com');
  assert.equal(data.roll_number, '12345678');
  assert.equal(data.section, 'CS53');
  assert.equal(data.semester, '6');
  assert.equal(data.academic_session, '2027 Spring');
  assert.equal(data.year, '2027');
  assert.equal(data.term, 'Spring');
  assert.equal(data.timetable_published, '14 Dec, 12:44 PM');

  assert.equal(data.classes.length, 2);
  // Classes are sorted by time string, so 08:00 comes before 09:00.
  assert.equal(data.classes[0].course, 'OS');
  assert.equal(data.classes[0].room, 'B201');
  assert.equal(data.classes[0].faculty_mobile, '');
  assert.deepEqual(data.classes[0].support_staff, []);

  assert.equal(data.classes[1].course, 'CC');
  assert.equal(data.classes[1].course_name, 'Cloud & Computing');
  assert.equal(data.classes[1].room, 'C25-A108');
  assert.deepEqual(data.classes[1].support_staff, [
    {
      role: 'TA',
      name: 'Alex & Co',
      code: 'T1',
      mobile: '555-0100',
      group: 'Lab',
    },
  ]);
});

test('parseDashboard ignores malformed support staff JSON', () => {
  const html = `<button data-dashboard-tt-chip data-course="X" data-day="Monday" data-time="09:00-10:00" data-room="R1" data-course-name="Test" data-support-staff-json="[not json]"></button>`;
  const data = parseDashboard(html);
  assert.deepEqual(data.classes[0].support_staff, []);
});

test('parseDashboard throws when no timetable entries exist', () => {
  assert.throws(() => parseDashboard('<div>login form</div>'), /No timetable entries found/);
});

test('syncKaya parses a successful login flow', async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    if (init?.method === 'GET') return mockResponse({ html: LOGIN_HTML, url: LOGIN_URL });
    return mockResponse({ html: DASHBOARD_HTML, url: 'https://kaya.cse.kiit.ac.in/dashboard/' });
  };
  try {
    const data = await syncKaya('user@example.com', 'hunter2');
    assert.equal(data.classes.length, 2);
    assert.equal(calls.length, 2);
    assert.equal(calls[1].init.method, 'POST');
    assert.equal(calls[1].init.headers.Referer, LOGIN_URL);
    assert.match(calls[1].init.body, /csrfmiddlewaretoken=csrf-token-123/);
    assert.match(calls[1].init.body, /username=user%40example.com/);
    assert.match(calls[1].init.body, /password=hunter2/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('syncKaya rejects an off-site redirect after the login page GET before sending credentials', async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    return mockResponse({ html: LOGIN_HTML, url: 'https://evil.example/login/' });
  };
  try {
    await assert.rejects(
      () => syncKaya('user@example.com', 'hunter2'),
      (error) => error instanceof KayaSyncError && error.code === 'NETWORK' && /unexpected address/i.test(error.message),
    );
    assert.equal(calls.length, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('syncKaya rejects an off-site redirect after submitting credentials', async () => {
  let callCount = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    callCount += 1;
    if (callCount === 1) return mockResponse({ html: LOGIN_HTML, url: LOGIN_URL });
    return mockResponse({ html: DASHBOARD_HTML, url: 'https://evil.example/dashboard/' });
  };
  try {
    await assert.rejects(
      () => syncKaya('user@example.com', 'hunter2'),
      (error) => error instanceof KayaSyncError && error.code === 'NETWORK' && /unexpected address/i.test(error.message),
    );
    assert.equal(callCount, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('syncKaya extracts CSRF token when value attribute comes before name', async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  // value-before-name attribute ordering (uncommon but valid HTML)
  const loginHtml = `
    <form method="post">
      <input type="hidden" value="csrf-token-reversed" name="csrfmiddlewaretoken">
    </form>
  `;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    if (init?.method === 'GET') return mockResponse({ html: loginHtml, url: LOGIN_URL });
    return mockResponse({ html: DASHBOARD_HTML, url: 'https://kaya.cse.kiit.ac.in/dashboard/' });
  };
  try {
    const data = await syncKaya('user@example.com', 'hunter2');
    assert.equal(data.classes.length, 2);
    assert.match(calls[1].init.body, /csrfmiddlewaretoken=csrf-token-reversed/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('syncKaya extracts CSRF token with extra attributes between name and value', async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  const loginHtml = `
    <form method="post">
      <input type="hidden" name="csrfmiddlewaretoken" id="csrf_token" value="csrf-token-with-attrs">
    </form>
  `;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    if (init?.method === 'GET') return mockResponse({ html: loginHtml, url: LOGIN_URL });
    return mockResponse({ html: DASHBOARD_HTML, url: 'https://kaya.cse.kiit.ac.in/dashboard/' });
  };
  try {
    const data = await syncKaya('user@example.com', 'hunter2');
    assert.equal(data.classes.length, 2);
    assert.match(calls[1].init.body, /csrfmiddlewaretoken=csrf-token-with-attrs/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('syncKaya reports login failed when the page contains invalid credentials text', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (init?.method === 'GET') {
      return mockResponse({ html: LOGIN_HTML, url: LOGIN_URL });
    }
    return mockResponse({
      html: '<form><input name="password" type="password"><p>Invalid username or password.</p></form>',
      url: LOGIN_URL,
    });
  };
  try {
    await assert.rejects(
      () => syncKaya('user@example.com', 'wrong-password'),
      (error) => error instanceof KayaSyncError && error.code === 'AUTH' && /login failed/i.test(error.message),
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('syncKaya reports a changed login page when no CSRF token is present', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => mockResponse({ html: '<form></form>', url: LOGIN_URL });
  try {
    await assert.rejects(
      () => syncKaya('user@example.com', 'hunter2'),
      (error) => error instanceof KayaSyncError && error.code === 'FORMAT',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('syncKaya reports an auth error when the dashboard is actually a login page', async () => {
  let callCount = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    callCount += 1;
    if (callCount === 1) return mockResponse({ html: LOGIN_HTML, url: LOGIN_URL });
    return mockResponse({
      html: '<form><input name="password" type="password"></form>',
      url: 'https://kaya.cse.kiit.ac.in/login/',
    });
  };
  try {
    await assert.rejects(
      () => syncKaya('user@example.com', 'wrong-password'),
      (error) => error instanceof KayaSyncError && error.code === 'AUTH',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
