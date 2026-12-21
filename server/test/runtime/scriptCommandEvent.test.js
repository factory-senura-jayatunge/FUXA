'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const vm = require('node:vm');
const EventEmitter = require('node:events');
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const Events = require('../../runtime/events');
const utils = require('../../runtime/utils');
const { createNodeRedRuntimeHelpers } = require('../../integrations/node-red');

const SECRET = 'script-command-fixture';
const SCRIPT_COMMAND = 'script-command';

// The client's own event name, read from the shipped service, so a rename on
// either side fails this test instead of silently dropping screen commands.
function clientScriptCommandEvent() {
    const source = fs.readFileSync(
        path.join(__dirname, '../../../client/src/app/_services/hmi.service.ts'), 'utf8');
    const match = source.match(/export enum IoEventTypes \{[^}]*?\bSCRIPT_COMMAND\s*=\s*'([^']+)'/);
    assert.ok(match, 'client IoEventTypes.SCRIPT_COMMAND not found in hmi.service.ts');
    return match[1];
}

// Use the browser client shipped by socket.io, with the existing ws dependency
// providing WebSocket in Node, as the operator screen does in the browser.
function loadBrowserClient() {
    const context = {
        WebSocket: require('ws'), setTimeout, clearTimeout, setInterval, clearInterval
    };
    const source = path.join(path.dirname(require.resolve('socket.io')), '../client-dist/socket.io.js');
    vm.runInNewContext(fs.readFileSync(source, 'utf8'), context, { filename: source });
    return context.io;
}

function registerRuntime(io, log) {
    const init = () => Promise.resolve();
    const dependencies = {
        bluebird: require('bluebird'), './events': Events, './utils': utils,
        path, jsonwebtoken: jwt, './localization': { init },
        './storage/daqstorage': { init, getNodeValues: () => Promise.resolve([]) },
        './devices/tag-permission': { isActive: () => false, canRead: () => true, canWrite: () => true },
        './devices': { init, getDevicesValues: () => ({}) }
    };
    for (const name of ['project', 'users', 'apikeys', 'plugins',
        'scheduler/scheduler-storage', 'scheduler/scheduler-service',
        'recipes/recipe-storage', 'recipes/recipe-service']) {
        dependencies[`./${name}`] = { init };
    }
    for (const name of ['alarms', 'notificator', 'scripts', 'jobs']) {
        dependencies[`./${name}`] = { create: () => ({}) };
    }
    const filename = path.join(__dirname, '../../runtime/index.js');
    const context = {
        module: { exports: {} }, console, setInterval() {},
        require(name) {
            assert.ok(Object.hasOwn(dependencies, name), `Unexpected dependency: ${name}`);
            return dependencies[name];
        }
    };
    vm.runInNewContext(fs.readFileSync(filename, 'utf8'), context, { filename });
    context.module.exports.init(io, {
        authJwt: {
            secretCode: SECRET,
            getGuestToken: () => jwt.sign({ id: 'guest', groups: 0 }, SECRET, { expiresIn: '1m' })
        }
    }, { secureEnabled: true, broadcastAll: false }, log, new EventEmitter());
    return context.module.exports;
}

describe('Runtime script commands reach the operator screens', () => {
    let httpServer;
    let io;
    let runtime;
    let connect;
    let clients;

    before(async () => {
        clients = [];
        const logger = { info() { }, warn() { }, error() { }, debug() { } };
        httpServer = http.createServer();
        io = new Server(httpServer, { serveClient: false, transports: ['websocket'] });
        runtime = registerRuntime(io, logger);
        io.on('connection', socket => socket.on('fixture:barrier', acknowledge => acknowledge()));
        await new Promise((resolve, reject) => {
            httpServer.once('error', reject);
            httpServer.listen(0, '127.0.0.1', resolve);
        });
        connect = loadBrowserClient();
    });

    after(async () => {
        clients.forEach(client => client.close());
        io.close();
        await new Promise(resolve => httpServer.close(resolve));
    });

    function screen() {
        const token = jwt.sign({ id: 'operator', groups: 1 }, SECRET, { expiresIn: '1m' });
        const client = connect(`http://127.0.0.1:${httpServer.address().port}`, {
            transports: ['websocket'], reconnection: false, forceNew: true,
            autoConnect: false, timeout: 3000, query: { token }
        });
        clients.push(client);
        return new Promise((resolve, reject) => {
            client.once('connect', () => resolve(client));
            client.once('connect_error', reject);
            client.connect();
        });
    }

    // Resolves with the next script command, or rejects if the screen loses its
    // connection first (an event sent without a name closes it with "parse error").
    function nextCommand(client, timeout = 3000) {
        return new Promise((resolve, reject) => {
            const done = () => {
                clearTimeout(timer);
                client.off(SCRIPT_COMMAND, onCommand);
                client.off('disconnect', onDisconnect);
            };
            const timer = setTimeout(() => { done(); reject(new Error(`Timed out waiting for ${SCRIPT_COMMAND}`)); }, timeout);
            // The browser client runs in its own vm context; copy the payload into
            // this realm so deepStrictEqual compares values, not prototypes.
            function onCommand(message) { done(); resolve(JSON.parse(JSON.stringify(message))); }
            function onDisconnect(reason) { done(); reject(new Error(`screen disconnected: ${reason}`)); }
            client.on(SCRIPT_COMMAND, onCommand);
            client.on('disconnect', onDisconnect);
        });
    }

    function barrier(client) {
        return new Promise(resolve => client.emit('fixture:barrier', resolve));
    }

    it('names SCRIPT_COMMAND the same as the event the client listens for', () => {
        assert.equal(Events.IoEventTypes.SCRIPT_COMMAND, SCRIPT_COMMAND);
        assert.equal(Events.IoEventTypes.SCRIPT_COMMAND, clientScriptCommandEvent());
    });

    it('delivers a server script $setView command to every connected screen', async () => {
        const screens = [await screen(), await screen()];
        const received = screens.map(client => nextCommand(client));

        runtime.scriptSendCommand({ command: 'SETVIEW', params: ['View2', true] });

        for (const message of await Promise.all(received)) {
            assert.deepEqual(message, { command: 'SETVIEW', params: ['View2', true] });
        }
        for (const client of screens) {
            await barrier(client);
            assert.equal(client.connected, true);
        }
    });

    it('delivers Node-RED set view and open card commands', async () => {
        const client = await screen();
        const helpers = createNodeRedRuntimeHelpers(runtime, {});

        let received = nextCommand(client);
        helpers.setView('View2', false);
        assert.deepEqual(await received, { command: 'SETVIEW', params: ['View2', false] });

        received = nextCommand(client);
        helpers.openCard('Card1', { left: 10 });
        assert.deepEqual(await received, { command: 'OPENCARD', params: ['Card1', { left: 10 }] });

        await barrier(client);
        assert.equal(client.connected, true);
    });
});
