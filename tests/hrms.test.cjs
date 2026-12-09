'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function appContext() {
  const element = { classList: { toggle() {}, add() {}, remove() {} }, lastChild: {}, innerHTML: '', querySelectorAll: () => [] };
  const storage = new Map();
  const context = vm.createContext({
    document: { getElementById: () => element, querySelectorAll: () => [], addEventListener() {} },
    window: { addEventListener() {}, setTimeout() {}, clearTimeout() {}, confirm: () => true },
    navigator: { onLine: true },
    localStorage: { getItem: (key) => storage.get(key) || null, setItem: (key, value) => storage.set(key, value), removeItem: (key) => storage.delete(key) },
    URL, console
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8'), context);
  vm.runInContext(`
    const realSaveState = saveState;
    saveState = () => true;
    showView = () => {};
    showToast = (message) => { lastMessage = message; };
    setDriveStatus = () => {};
    let lastMessage = '';
    state = hydrateState(makeDefaultState());
    driveAccountEmail = 'hr@example.test';
    driveHistoryReady = true;
    let remoteData = hydrateState(JSON.parse(JSON.stringify(state)));
    let uploads = 0;
    let confirmations = [];
    window.confirm = (message) => { confirmations.push(message); return true; };
    getDriveAccessToken = async () => 'synthetic';
    findOrCreateDriveFolder = async () => ({ id: 'folder' });
    findDriveFile = async () => ({ id: 'backup' });
    loadDriveBackup = async () => hydrateState(JSON.parse(JSON.stringify(remoteData)));
    uploadDriveFile = async (token, folder, name, contents) => { uploads++; remoteData = JSON.parse(contents); };
  `, context);
  return context;
}

function addEmployee(context, key = 'employee-1', options = {}) {
  const data = {
    name: 'Ms. Test Employee', phone: '9876543210', code: key, designation: 'Designer',
    grossPaise: 3100000, active: true, autoDeduct: true, ...options
  };
  vm.runInContext(`
    state.hrEvents = mergeHrEvents(state.hrEvents, [
      hrEvent('employee', ${JSON.stringify(key)}, null, ${JSON.stringify(data)})
    ]);
    remoteData = hydrateState(JSON.parse(JSON.stringify(state)));
  `, context);
}

function addAttendance(context, date, status, employeeId = 'employee-1') {
  vm.runInContext(`
    {
      const key = ${JSON.stringify(`${employeeId}|${date}`)};
      const previous = hrHead(state.hrEvents, 'attendance', key);
      state.hrEvents = mergeHrEvents(state.hrEvents, [hrEvent('attendance', key, previous, {
        employeeId: ${JSON.stringify(employeeId)}, date: ${JSON.stringify(date)}, status: ${JSON.stringify(status)}, reason: previous ? 'Correction' : ''
      })]);
      remoteData = hydrateState(JSON.parse(JSON.stringify(state)));
    }
  `, context);
}

test('payroll uses reviewed unpaid days, gross and calendar days with exact paise rounding', () => {
  const context = appContext();
  addEmployee(context);
  addAttendance(context, '2026-01-03', 'absent');
  addAttendance(context, '2026-01-04', 'half');
  addAttendance(context, '2026-01-05', 'paid-leave');
  const result = JSON.parse(vm.runInContext("JSON.stringify(hrPayrollSnapshot(state.hrEvents, 'employee-1', '2026-01', 50000, { ...hrEmptyDeductions(), pf: 100000, tds: 100000 }, 'Studio'))", context));
  assert.equal(result.totalDays, 31);
  assert.equal(result.reviewedDays, 3);
  assert.equal(result.unpaidHalfDays, 3);
  assert.equal(result.attendanceDeductionPaise, 150000);
  assert.equal(result.netPaise, 2800000);
  assert.equal(result.deductions.pf, 100000);
  assert.equal(result.deductions.tds, 100000);
  assert.equal(vm.runInContext("hrDaysInMonth('2024-02')", context), 29);
  assert.equal(vm.runInContext("hrParseAmount('10.19')", context), 1019);
  assert.equal(vm.runInContext("hrParseAmount('1.001')", context), null);
  assert.throws(() => vm.runInContext("hrPayrollSnapshot(state.hrEvents, 'employee-1', '2026-01', 0, { ...hrEmptyDeductions(), other: 9999999 }, 'Studio')", context), /deductions exceed/);
});

test('attendance correction preserves earlier entries and updates future payroll only', () => {
  const context = appContext();
  addEmployee(context);
  addAttendance(context, '2026-01-03', 'absent');
  vm.runInContext(`
    var before = hrPayrollSnapshot(state.hrEvents, 'employee-1', '2026-01', 0, hrEmptyDeductions(), 'Studio');
    var draft = hrEvent('payslip', 'employee-1|2026-01', null, { status: 'draft', reason: '', snapshot: before });
    state.hrEvents = mergeHrEvents(state.hrEvents, [draft]);
  `, context);
  addAttendance(context, '2026-01-03', 'present');
  assert.equal(vm.runInContext("state.hrEvents.filter((entry) => entry.kind === 'attendance').length", context), 2);
  assert.equal(vm.runInContext("before.attendanceDeductionPaise", context), 100000);
  assert.equal(vm.runInContext("hrPayrollSnapshot(state.hrEvents, 'employee-1', '2026-01', 0, hrEmptyDeductions(), 'Studio').attendanceDeductionPaise", context), 0);
  assert.doesNotThrow(() => vm.runInContext('hydrateState(JSON.parse(JSON.stringify(state)))', context));
});

test('disabling automatic deductions and unreviewed dates never create an absence deduction', () => {
  const context = appContext();
  addEmployee(context, 'employee-1', { autoDeduct: false });
  addAttendance(context, '2026-02-01', 'absent');
  const result = JSON.parse(vm.runInContext("JSON.stringify(hrPayrollSnapshot(state.hrEvents, 'employee-1', '2026-02', 0, hrEmptyDeductions(), 'Studio'))", context));
  assert.equal(result.reviewedDays, 1);
  assert.equal(result.unpaidHalfDays, 2);
  assert.equal(result.attendanceDeductionPaise, 0);
  assert.equal(result.netPaise, result.grossPaise);
});

test('batch generation makes missing active employee drafts and never overwrites existing slips', async () => {
  const context = appContext();
  addEmployee(context, 'employee-1');
  addEmployee(context, 'employee-2');
  addEmployee(context, 'employee-3', { active: false });
  vm.runInContext("hrMonth = '2026-01';", context);
  await vm.runInContext('generateHrDrafts()', context);
  assert.equal(vm.runInContext("state.hrEvents.filter((entry) => entry.kind === 'payslip').length", context), 2);
  assert.equal(vm.runInContext('uploads', context), 1);
  assert.match(vm.runInContext('confirmations[0]', context), /62 unreviewed employee-days/);
  await vm.runInContext('generateHrDrafts()', context);
  assert.equal(vm.runInContext('uploads', context), 1);
  assert.match(vm.runInContext('lastMessage', context), /no missing drafts/);
});

test('HRMS makes payslip generation and PDF export visible for each employee', async () => {
  const context = appContext();
  addEmployee(context);
  vm.runInContext("hrMonth = '2026-01'; currentView = 'hr';", context);
  let html = vm.runInContext('renderHr()', context);
  assert.ok(html.indexOf('Generate payslips') < html.indexOf('<h2>Attendance</h2>'));
  assert.match(html, /data-action="hr-generate-drafts"[^>]*>Generate payslip drafts/);
  assert.match(html, /data-action="hr-edit-payslip"[^>]*>Generate payslip draft/);

  await vm.runInContext('generateHrDrafts()', context);
  html = vm.runInContext('renderHr()', context);
  assert.match(html, /data-action="hr-export-payslip"[^>]*>Download draft PDF/);
  vm.runInContext(`
    let exportDetails;
    exportPaymentStatementPdf = (...args) => { exportDetails = args; };
    var payslip = hrHead(state.hrEvents, 'payslip', 'employee-1|2026-01');
    handleAction({ dataset: { action: 'hr-export-payslip', hrEventId: payslip.id } });
  `, context);
  assert.match(vm.runInContext('exportDetails[0]', context), /DRAFT PAYSLIP/);
  assert.equal(vm.runInContext('exportDetails[1]', context), 'Payslip');
  assert.equal(vm.runInContext('exportDetails[2]', context), '2026-01 - employee-1');

  await vm.runInContext('issueHrPayslip(payslip.id)', context);
  html = vm.runInContext('renderHr()', context);
  assert.match(html, /data-action="hr-export-payslip"[^>]*>Download PDF/);
  vm.runInContext(`
    payslip = hrHead(state.hrEvents, 'payslip', 'employee-1|2026-01');
    handleAction({ dataset: { action: 'hr-export-payslip', hrEventId: payslip.id } });
  `, context);
  assert.match(vm.runInContext('exportDetails[0]', context), />PAYSLIP</);
  assert.doesNotMatch(vm.runInContext('exportDetails[0]', context), /DRAFT PAYSLIP/);
});

test('issuing requires a current draft and preserves its version', async () => {
  const context = appContext();
  addEmployee(context);
  vm.runInContext("hrMonth = '2026-01';", context);
  await vm.runInContext('generateHrDrafts()', context);
  vm.runInContext("var draft = hrHead(state.hrEvents, 'payslip', 'employee-1|2026-01');", context);
  addAttendance(context, '2026-01-04', 'absent');
  await vm.runInContext('issueHrPayslip(draft.id)', context);
  assert.match(vm.runInContext('lastMessage', context), /Revise this draft/);
  assert.equal(vm.runInContext('uploads', context), 1);
  vm.runInContext(`
    var revised = hrEvent('payslip', draft.key, draft, {
      status: 'draft', reason: 'Corrected attendance',
      snapshot: hrPayrollSnapshot(state.hrEvents, 'employee-1', '2026-01', 0, hrEmptyDeductions(), state.settings.companyName)
    });
    state.hrEvents = mergeHrEvents(state.hrEvents, [revised]);
    remoteData = hydrateState(JSON.parse(JSON.stringify(state)));
  `, context);
  await vm.runInContext('issueHrPayslip(revised.id)', context);
  assert.equal(vm.runInContext("hrHead(state.hrEvents, 'payslip', draft.key).data.status", context), 'issued');
  assert.equal(vm.runInContext("state.hrEvents.filter((entry) => entry.kind === 'payslip').length", context), 3);
  assert.match(vm.runInContext("renderHrPayslip(hrHead(state.hrEvents, 'payslip', draft.key))", context), /PAYSLIP/);
  assert.match(vm.runInContext('confirmations[1]', context), /30 day\(s\) have no reviewed attendance/);
});

test('HR revisions merge without loss and conflicting edits are not silently chosen', () => {
  const context = appContext();
  addEmployee(context);
  vm.runInContext(`
    var base = hydrateState(JSON.parse(JSON.stringify(state)));
    var original = hrHead(base.hrEvents, 'employee', 'employee-1');
    var left = hrEvent('employee', original.key, original, { ...original.data, designation: 'Manager' });
    var right = hrEvent('employee', original.key, original, { ...original.data, designation: 'Architect' });
    var a = hydrateState(JSON.parse(JSON.stringify(base)));
    var b = hydrateState(JSON.parse(JSON.stringify(base)));
    a.hrEvents = mergeHrEvents(a.hrEvents, [left]);
    b.hrEvents = mergeHrEvents(b.hrEvents, [right]);
    var merged = mergeDriveData(a, b);
  `, context);
  assert.equal(vm.runInContext('merged.hrEvents.length', context), 3);
  assert.throws(() => vm.runInContext("hrHead(merged.hrEvents, 'employee', 'employee-1')", context), /Concurrent HR changes/);
  assert.equal(vm.runInContext("hydrateState(JSON.parse(JSON.stringify(merged))).hrEvents.length", context), 3);
});

test('HR writes wait for Drive, detect remote edits and do not silently discard local data', async () => {
  const context = appContext();
  addEmployee(context);
  vm.runInContext(`
    var original = hrHead(state.hrEvents, 'employee', 'employee-1');
    var localChange = hrEvent('employee', original.key, original, { ...original.data, designation: 'Manager' });
    var remoteChange = hrEvent('employee', original.key, original, { ...original.data, designation: 'Architect' });
    remoteData.hrEvents = mergeHrEvents(remoteData.hrEvents, [remoteChange]);
  `, context);
  const result = await vm.runInContext('commitHrEvents([localChange])', context);
  assert.equal(result, false);
  assert.equal(vm.runInContext('uploads', context), 0);
  assert.equal(vm.runInContext("hrHead(state.hrEvents, 'employee', 'employee-1').data.designation", context), 'Designer');
  assert.match(vm.runInContext('lastMessage', context), /changed elsewhere/);
});

test('an unverified HR upload remains recoverable from Drive without changing local records', async () => {
  const context = appContext();
  addEmployee(context);
  vm.runInContext(`
    var before = hrHead(state.hrEvents, 'employee', 'employee-1');
    var changed = hrEvent('employee', before.key, before, { ...before.data, designation: 'Manager' });
    var originalLoad = loadDriveBackup;
    var loads = 0;
    loadDriveBackup = async (...args) => {
      if (++loads === 2) throw new Error('verification failed');
      return originalLoad(...args);
    };
  `, context);
  assert.equal(await vm.runInContext('commitHrEvents([changed])', context), false);
  assert.equal(vm.runInContext('driveHistoryReady', context), false);
  assert.equal(vm.runInContext("hrHead(state.hrEvents, 'employee', 'employee-1').data.designation", context), 'Designer');
  assert.equal(vm.runInContext("hrHead(mergeDriveData(state, hydrateState(remoteData)).hrEvents, 'employee', 'employee-1').data.designation", context), 'Manager');
  assert.match(vm.runInContext('lastMessage', context), /Drive may have changed/);
});

test('HR backup validation rejects missing revision parents and tampered payslip amounts', () => {
  const context = appContext();
  addEmployee(context);
  vm.runInContext(`
    var snapshot = hrPayrollSnapshot(state.hrEvents, 'employee-1', '2026-01', 0, hrEmptyDeductions(), 'Studio');
    var slip = hrEvent('payslip', 'employee-1|2026-01', null, { status: 'draft', reason: '', snapshot });
    state.hrEvents = mergeHrEvents(state.hrEvents, [slip]);
    var tampered = JSON.parse(JSON.stringify(state));
    tampered.hrEvents.find((entry) => entry.kind === 'payslip').data.snapshot.netPaise += 1;
    var orphan = JSON.parse(JSON.stringify(state));
    orphan.hrEvents.find((entry) => entry.kind === 'payslip').previousId = 'missing';
  `, context);
  assert.throws(() => vm.runInContext('hydrateState(tampered)', context), /Payslip history is invalid/);
  assert.throws(() => vm.runInContext('hydrateState(orphan)', context), /missing or invalid revision/);
});

test('HR role is restricted in the interface and connected local state excludes HR history', () => {
  const context = appContext();
  addEmployee(context);
  vm.runInContext("state.settings.roleAssignments = [{ email: driveAccountEmail, role: 'hr' }];", context);
  assert.equal(vm.runInContext("hasPermission('hr.edit')", context), true);
  assert.equal(vm.runInContext("hasPermission(ACTION_PERMISSIONS['hr-employee-new'])", context), false);
  assert.doesNotMatch(vm.runInContext('renderHr()', context), /id="hrEmployeeForm"|data-action="hr-employee-edit"/);
  assert.equal(vm.runInContext("hasPermission('invoices.edit')", context), false);
  assert.doesNotMatch(vm.runInContext('renderDashboard()', context), /Saved quote value/);
  vm.runInContext('realSaveState({ syncDrive: false });', context);
  assert.equal(vm.runInContext("JSON.parse(localStorage.getItem(STORAGE_KEY)).hrEvents.length", context), 0);
});

test('HR staff cannot upload employee changes but can still upload attendance', async () => {
  const context = appContext();
  addEmployee(context);
  vm.runInContext(`
    state.settings.roleAssignments = [{ email: driveAccountEmail, role: 'hr' }];
    remoteData.settings.roleAssignments = [{ email: driveAccountEmail, role: 'hr' }];
    const employee = hrHead(state.hrEvents, 'employee', 'employee-1');
    const employeeEdit = hrEvent('employee', employee.key, employee, { ...employee.data, designation: 'Manager' });
    const attendance = hrEvent('attendance', 'employee-1|2026-01-03', null,
      { employeeId: 'employee-1', date: '2026-01-03', status: 'present', reason: '' });
  `, context);
  assert.equal(await vm.runInContext('commitHrEvents([employeeEdit])', context), false);
  assert.equal(vm.runInContext('uploads', context), 0);
  assert.equal(await vm.runInContext('commitHrEvents([attendance])', context), true);
  assert.equal(vm.runInContext('uploads', context), 1);
});

test('employee saves check the latest Admin permission before uploading', async () => {
  const context = appContext();
  addEmployee(context);
  vm.runInContext(`
    const employee = hrHead(state.hrEvents, 'employee', 'employee-1');
    const employeeEdit = hrEvent('employee', employee.key, employee, { ...employee.data, designation: 'Manager' });
    remoteData.settings.roleAssignments = [{ email: driveAccountEmail, role: 'hr' }];
    remoteData.settings.updatedAt = '9999-01-01';
  `, context);
  assert.equal(await vm.runInContext('commitHrEvents([employeeEdit])', context), false);
  assert.equal(vm.runInContext('uploads', context), 0);
  assert.match(vm.runInContext('lastMessage', context), /permission.*changed/i);
});
