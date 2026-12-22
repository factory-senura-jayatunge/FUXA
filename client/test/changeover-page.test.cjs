const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const ts = require('typescript');
const rxjs = require('rxjs');

const appDir = path.join(__dirname, '../src/app');
const decorator = () => () => {};
const angularCore = { Component: decorator, Injectable: decorator, Inject: decorator };

// Transpile a shipped component and run it with only Angular and its services stubbed.
function load(relative, imports) {
    const filename = path.join(appDir, relative);
    const result = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
        fileName: filename, compilerOptions: { module: ts.ModuleKind.CommonJS,
            target: ts.ScriptTarget.ES2022, experimentalDecorators: true }, reportDiagnostics: true
    });
    assert.equal(result.diagnostics.length, 0);
    const exports = {};
    vm.runInNewContext(result.outputText, { exports, require: id => {
        if (!(id in imports)) {
            throw new Error(`unexpected import ${id}`);
        }
        return imports[id];
    } }, { filename });
    return exports;
}

const ProgressStub = class RecipeProgressStub {};
const { ChangeoverComponent, CHANGEOVER_SOURCE } = load('changeover/changeover.component.ts', {
    '@angular/core': angularCore,
    'rxjs': rxjs,
    '../recipes/recipe-progress/recipe-progress.component': { RecipeProgressComponent: ProgressStub }
});

const done = value => ({ subscribe(observer) { observer.next?.(value); return { unsubscribe() {} }; } });
const failed = error => ({ subscribe(observer) { observer.error?.(error); return { unsubscribe() {} }; } });

const entries = [
    { id: 'e_1', tagId: 't_force', tagName: 'Press force', tagType: 'real', value: 14.5 },
    { id: 'e_2', tagId: 't_depth', tagName: 'Press depth', tagType: 'real', value: 0 }
];
const typeA = { id: 'r_press', data: { id: 'r_press', name: 'Press-fit', entries: [] } };
const typeB = { id: 'r_weld', data: { id: 'r_weld', name: 'Welding', entries: [] } };
const variantA = { id: 'r_var_a', data: { id: 'r_var_a', typeId: 'r_press', name: 'Bracket A', entries } };
const variantB = { id: 'r_var_b', data: { id: 'r_var_b', typeId: 'r_press', name: 'Bracket B', entries: [] } };

function page({ types = [typeA], variants = { r_press: [variantA, variantB] }, query = {}, download = () => done({ result: 'started' }) } = {}) {
    const calls = { downloads: [], dialogs: [], closed: 0 };
    let afterClosed = null;
    const recipeService = {
        getRecipeTypes: () => done({ recipes: types }),
        getRecipeInstances: typeId => done({ recipes: variants[typeId] || [] }),
        downloadRecipe: (id, source) => { calls.downloads.push([id, source]); return download(); }
    };
    const dialog = { open: (component, config) => {
        calls.dialogs.push({ component, config });
        return { close: () => { calls.closed++; afterClosed?.(); }, afterClosed: () => ({ subscribe: fn => { afterClosed = fn; } }) };
    } };
    const route = { snapshot: { queryParamMap: { get: key => query[key] ?? null } } };
    const translate = { instant: key => key };
    const component = new ChangeoverComponent(recipeService, dialog, route, translate);
    component.ngOnInit();
    return { component, calls, closeDialog: () => afterClosed?.() };
}

test('a single recipe type is chosen for the operator and its variants are listed', () => {
    const { component } = page();
    assert.equal(component.selectedTypeId, 'r_press');
    assert.equal(component.showTypePicker, false);
    assert.deepEqual(component.variants.map(v => v.id), ['r_var_a', 'r_var_b']);
});

test('several types show the type picker until one is chosen', () => {
    const { component } = page({ types: [typeA, typeB] });
    assert.equal(component.selectedTypeId, null);
    assert.equal(component.showTypePicker, true);
    component.selectType('r_press');
    assert.equal(component.variants.length, 2);
});

test('a tablet pinned with ?type= skips the type picker', () => {
    const { component } = page({ types: [typeA, typeB], query: { type: 'r_press' } });
    assert.equal(component.selectedTypeId, 'r_press');
    assert.equal(component.showTypePicker, false);
});

test('a pinned type that does not exist shows an error instead of another type', () => {
    const { component } = page({ types: [typeA, typeB], query: { type: 'r_missing' } });
    assert.equal(component.selectedTypeId, null);
    assert.equal(component.error, 'changeover.type-not-found');
});

test('picking a variant shows the values it will send', () => {
    const { component } = page();
    component.selectVariant(variantA);
    assert.deepEqual(component.entries.map(e => [e.tagName, component.formatValue(e)]), [['Press force', '14.5'], ['Press depth', '0']]);
});

test('download opens the progress dialog and starts one download from this page', () => {
    const { component, calls } = page();
    component.selectVariant(variantA);
    component.onDownload();
    component.onDownload();
    assert.deepEqual(calls.downloads, [['r_var_a', CHANGEOVER_SOURCE]]);
    assert.equal(CHANGEOVER_SOURCE, 'changeover-page');
    assert.equal(calls.dialogs.length, 1);
    assert.equal(calls.dialogs[0].component, ProgressStub);
    assert.deepEqual(JSON.parse(JSON.stringify(calls.dialogs[0].config.data)), { recipeId: 'r_var_a', recipeName: 'Bracket A', mode: 'download', totalEntries: 2 });
    assert.equal(component.running, true);
});

test('the variant cannot change while a download runs, and can again after the dialog closes', () => {
    const { component, closeDialog } = page();
    component.selectVariant(variantA);
    component.onDownload();
    component.selectVariant(variantB);
    component.onBackToVariants();
    assert.equal(component.selectedVariant, variantA);
    closeDialog();
    assert.equal(component.running, false);
    component.selectVariant(variantB);
    assert.equal(component.selectedVariant, variantB);
});

test('a variant without values cannot be downloaded', () => {
    const { component, calls } = page();
    component.selectVariant(variantB);
    component.onDownload();
    assert.equal(calls.downloads.length, 0);
    assert.equal(calls.dialogs.length, 0);
});

test('a refused download closes the dialog and shows the server message', () => {
    const { component, calls } = page({ download: () => failed({ error: { error: 'Recipe execution already in progress' } }) });
    component.selectVariant(variantA);
    component.onDownload();
    assert.equal(calls.closed, 1);
    assert.equal(component.running, false);
    assert.equal(component.error, 'Recipe execution already in progress');
});

test('Cancel in the progress dialog cancels this recipe on the server', () => {
    const { RecipeProgressComponent } = load('recipes/recipe-progress/recipe-progress.component.ts', {
        '@angular/core': angularCore,
        '@angular/material/dialog': { MAT_DIALOG_DATA: 'MAT_DIALOG_DATA' },
        'rxjs': rxjs
    });
    const canceled = [];
    const progress = new RecipeProgressComponent({ close() {} }, { recipeId: 'r_var_a', mode: 'download', totalEntries: 2 },
        { cancelRecipeExecution: id => canceled.push(id) });
    progress.onCancel();
    assert.deepEqual(canceled, ['r_var_a']);
});

test('the page has its own route behind the login guard and is declared in the app module', () => {
    const routing = fs.readFileSync(path.join(appDir, 'app.routing.ts'), 'utf8');
    const module = fs.readFileSync(path.join(appDir, 'app.module.ts'), 'utf8');
    assert.match(routing, /\{ path: 'changeover', component: ChangeoverComponent, canActivate: \[AuthGuard\] \}/);
    assert.match(module, /declarations: \[[\s\S]*\bChangeoverComponent,/);
});

test('the server returns the app for /changeover so a tablet can open it directly', () => {
    const main = fs.readFileSync(path.join(__dirname, '../../server/main.js'), 'utf8');
    const shellRoutes = main.match(/const SHELL_ROUTES = \[([\s\S]*?)\];/)[1];
    assert.match(shellRoutes, /'\/changeover',/);
});

test('every text on the page has an English translation', () => {
    const template = fs.readFileSync(path.join(appDir, 'changeover/changeover.component.html'), 'utf8')
        + fs.readFileSync(path.join(appDir, 'changeover/changeover.component.ts'), 'utf8');
    const en = JSON.parse(fs.readFileSync(path.join(__dirname, '../src/assets/i18n/en.json'), 'utf8'));
    const keys = [...new Set([...template.matchAll(/'(changeover\.[a-z-]+)'/g)].map(m => m[1]))];
    assert.ok(keys.length > 5);
    assert.deepEqual(keys.filter(key => !en.changeover?.[key.split('.')[1]]), []);
});

test('touch targets on the page are at least 48 px high', () => {
    const scss = fs.readFileSync(path.join(appDir, 'changeover/changeover.component.scss'), 'utf8');
    const heights = [...scss.matchAll(/min-height: (\d+)px/g)].map(m => Number(m[1]));
    assert.ok(heights.length >= 3);
    heights.forEach(h => assert.ok(h >= 48, `min-height ${h}px is below 48px`));
});
