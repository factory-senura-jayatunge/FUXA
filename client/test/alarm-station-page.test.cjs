const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const ts = require('typescript');
const rxjs = require('rxjs');
const operators = require('rxjs/operators');

const appDir = path.join(__dirname, '../src/app');
const decorator = () => () => {};

// Transpile a shipped file and run it with only Angular and its services stubbed.
function load(relative, imports, context = {}) {
    const filename = path.join(appDir, relative);
    const result = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
        fileName: filename, compilerOptions: { module: ts.ModuleKind.CommonJS,
            target: ts.ScriptTarget.ES2022, experimentalDecorators: true }, reportDiagnostics: true
    });
    assert.equal(result.diagnostics.length, 0);
    const exports = {};
    vm.runInNewContext(result.outputText, { exports, ...context, require: id => {
        if (!(id in imports)) {
            throw new Error(`unexpected import ${id} in ${relative}`);
        }
        return imports[id];
    } }, { filename });
    return exports;
}

const alarmModel = load('_models/alarm.ts', { '../_helpers/utils': { Utils: {} } });

// Fake timers so the 5-second confirm window can be tested without waiting.
const timers = { next: 1, pending: new Map() };
const fakeTimers = {
    setTimeout: (fn, ms) => { const id = timers.next++; timers.pending.set(id, { fn, ms }); return id; },
    clearTimeout: id => timers.pending.delete(id)
};
function runTimers() {
    const due = [...timers.pending.entries()];
    timers.pending.clear();
    due.forEach(([, t]) => t.fn());
    return due.map(([, t]) => t.ms);
}

const { AlarmStationComponent, STATION_ALARMS_SOURCE, CRITICAL_PRIORITY, CONFIRM_TIMEOUT_MS } = load('alarms/alarm-station/alarm-station.component.ts', {
    '@angular/core': { Component: decorator },
    'rxjs': rxjs,
    'rxjs/operators': operators,
    '../../_models/alarm': alarmModel
}, fakeTimers);

const alarm = (name, type, group, ontime, extra = {}) =>
    ({ name: `${name}^~^${type}`, type, group, ontime, text: `${name} text`, status: 'N', toack: 1, ...extra });

const sample = [
    alarm('press-force', 'high', 'Press 1', 1000),
    alarm('door-open', 'highhigh', 'Press 1', 3000),
    alarm('oil-level', 'low', 'Press 2', 4000),
    alarm('air-pressure', 'info', 'Press 1', 2000, { toack: 0, status: 'NA' })
];

function page({ station = 'Press 1', ack = () => rxjs.of(null), alarms = sample } = {}) {
    timers.pending.clear();
    const acks = [];
    const hmiService = {
        getAlarmsValues: () => rxjs.of(JSON.parse(JSON.stringify(alarms))),
        setAlarmAck: (name, source) => { acks.push([name, source]); return ack(); }
    };
    const languageService = { getTranslation: () => null };
    const translateService = { instant: key => key };
    const route = { snapshot: { queryParamMap: { get: key => (key === 'station' ? station : null) } } };
    const component = new AlarmStationComponent(hmiService, languageService, translateService, route);
    component.station = station;
    component.updateAlarms(JSON.parse(JSON.stringify(alarms)));
    const find = name => component.alarms.find(a => a.name.startsWith(name));
    return { component, acks, find };
}

test('shows only the station\'s alarms, newest first', () => {
    const { component } = page();
    assert.deepEqual(component.alarms.map(a => a.name), ['door-open^~^highhigh', 'air-pressure^~^info', 'press-force^~^high']);
});

test('without a station the page shows every station\'s alarms', () => {
    const { component } = page({ station: null });
    assert.equal(component.alarms.length, 4);
    assert.equal(component.alarms[0].name, 'oil-level^~^low');
});

test('one tap acknowledges a non-critical alarm, marked as coming from this page', () => {
    const { component, acks, find } = page();
    component.onAck(find('press-force'));
    assert.deepEqual(acks, [['press-force^~^high', 'tablet-alarms']]);
    assert.equal(STATION_ALARMS_SOURCE, 'tablet-alarms');
    assert.equal(find('press-force').toack, false);
});

test('a critical alarm needs a second tap to acknowledge', () => {
    const { component, acks, find } = page();
    assert.equal(CRITICAL_PRIORITY, 'highhigh');
    component.onAck(find('door-open'));
    assert.deepEqual(acks, []);
    assert.equal(component.confirmName, 'door-open^~^highhigh');
    component.onAck(find('door-open'));
    assert.deepEqual(acks, [['door-open^~^highhigh', 'tablet-alarms']]);
    assert.equal(component.confirmName, null);
});

test('a tap elsewhere on the page cancels the critical confirm and sends nothing', () => {
    const { component, acks, find } = page();
    component.onAck(find('door-open'));
    component.onPageTap();
    assert.equal(component.confirmName, null);
    component.onAck(find('door-open'));
    assert.deepEqual(acks, []);
    assert.equal(component.confirmName, 'door-open^~^highhigh');
});

test('the critical confirm expires after 5 seconds and sends nothing', () => {
    const { component, acks, find } = page();
    component.onAck(find('door-open'));
    assert.deepEqual(runTimers(), [CONFIRM_TIMEOUT_MS]);
    assert.equal(CONFIRM_TIMEOUT_MS, 5000);
    assert.equal(component.confirmName, null);
    assert.deepEqual(acks, []);
});

test('the button tap does not count as a tap elsewhere', () => {
    const { component, find } = page();
    let stopped = 0;
    component.onAck(find('door-open'), { stopPropagation: () => stopped++ });
    assert.equal(stopped, 1);
    assert.equal(component.confirmName, 'door-open^~^highhigh');
});

test('an alarm that is already acknowledged, or that the user may not acknowledge, sends nothing', () => {
    const { component, acks, find } = page();
    component.onAck(find('air-pressure'));
    assert.deepEqual(acks, []);
});

test('a second tap while the acknowledgement is on its way sends nothing more', () => {
    const inFlight = new rxjs.Subject();
    const { component, acks, find } = page({ ack: () => inFlight });
    component.onAck(find('press-force'));
    component.onAck(find('press-force'));
    assert.equal(acks.length, 1);
    inFlight.next(null);
    assert.equal(component.pending.size, 0);
});

test('a failed acknowledgement shows an error and can be tried again', () => {
    let fail = true;
    const { component, acks, find } = page({ ack: () => (fail ? rxjs.throwError(() => new Error('offline')) : rxjs.of(null)) });
    component.onAck(find('press-force'));
    assert.equal(component.error, 'station-alarms.ack-failed');
    assert.equal(find('press-force').toack, true);
    fail = false;
    component.onAck(find('press-force'));
    assert.equal(acks.length, 2);
    assert.equal(find('press-force').toack, false);
});

test('the confirm is dropped when the alarm no longer needs acknowledging', () => {
    const { component, find } = page();
    component.onAck(find('door-open'));
    component.updateAlarms(sample.filter(a => !a.name.startsWith('door-open')));
    assert.equal(component.confirmName, null);
});

test('the alarm text shows the alarm value', () => {
    const { component } = page({ alarms: [alarm('force', 'high', 'Press 1', 1, { text: 'Force %d kN', value: 14.5 })] });
    assert.equal(component.alarms[0].text, 'Force 14.5 kN');
});

test('the page polls the server for alarms and stops when closed', async () => {
    let calls = 0;
    const hmiService = { getAlarmsValues: () => { calls++; return rxjs.of(sample); }, setAlarmAck: () => rxjs.of(null) };
    const route = { snapshot: { queryParamMap: { get: () => 'Press 2' } } };
    const component = new AlarmStationComponent(hmiService, { getTranslation: () => null }, { instant: k => k }, route);
    component.ngOnInit();
    await new Promise(resolve => setTimeout(resolve, 20));
    component.ngOnDestroy();
    assert.equal(calls, 1);
    assert.equal(component.station, 'Press 2');
    assert.deepEqual(component.alarms.map(a => a.name), ['oil-level^~^low']);
});

test('the page has its own route behind the login guard and is declared in the app module', () => {
    const routing = fs.readFileSync(path.join(appDir, 'app.routing.ts'), 'utf8');
    const module = fs.readFileSync(path.join(appDir, 'app.module.ts'), 'utf8');
    assert.match(routing, /\{ path: 'station-alarms', component: AlarmStationComponent, canActivate: \[AuthGuard\] \}/);
    assert.match(module, /declarations: \[[\s\S]*\bAlarmStationComponent,/);
});

test('the server returns the app for /station-alarms so a tablet can open it directly', () => {
    const main = fs.readFileSync(path.join(__dirname, '../../server/main.js'), 'utf8');
    const shellRoutes = main.match(/const SHELL_ROUTES = \[([\s\S]*?)\];/)[1];
    assert.match(shellRoutes, /'\/station-alarms',/);
});

test('every text on the page has an English translation', () => {
    const source = fs.readFileSync(path.join(appDir, 'alarms/alarm-station/alarm-station.component.html'), 'utf8')
        + fs.readFileSync(path.join(appDir, 'alarms/alarm-station/alarm-station.component.ts'), 'utf8');
    const en = JSON.parse(fs.readFileSync(path.join(__dirname, '../src/assets/i18n/en.json'), 'utf8'));
    const keys = [...new Set([...source.matchAll(/'(station-alarms\.[a-z-]+)'/g)].map(m => m[1]))];
    assert.ok(keys.length >= 6);
    assert.deepEqual(keys.filter(key => !en['station-alarms']?.[key.split('.')[1]]), []);
});

test('touch targets on the page are at least 48 px high', () => {
    const scss = fs.readFileSync(path.join(appDir, 'alarms/alarm-station/alarm-station.component.scss'), 'utf8');
    const heights = [...scss.matchAll(/min-height: (\d+)px/g)].map(m => Number(m[1]));
    assert.ok(heights.length >= 2);
    heights.forEach(h => assert.ok(h >= 48, `min-height ${h}px is below 48px`));
});
