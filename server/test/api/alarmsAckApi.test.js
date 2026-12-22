'use strict';

const http = require('http');
const express = require('express');
const sinon = require('sinon');

const alarmsApi = require('../../api/alarms');

let expect;

function postRequest(server, path, body) {
    return new Promise((resolve, reject) => {
        const postData = JSON.stringify(body);
        const req = http.request({
            host: '127.0.0.1',
            port: server.address().port,
            method: 'POST',
            path,
            headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(postData) }
        }, (res) => {
            res.resume();
            res.on('end', () => resolve({ statusCode: res.statusCode }));
        });
        req.on('error', reject);
        req.write(postData);
        req.end();
    });
}

describe('Alarms API: POST /api/alarmack', () => {
    let server, runtime, info;

    before(async () => {
        const chai = await import('chai');
        expect = chai.expect;
    });

    beforeEach(async () => {
        info = sinon.spy();
        runtime = {
            project: {},
            logger: { info, error() {}, warn() {} },
            alarmsMgr: { setAlarmAck: sinon.stub().resolves(true) }
        };
        alarmsApi.init(runtime, (req, res, next) => { req.userId = 'operator-7'; next(); }, () => 1);
        const app = express();
        app.use(express.json());
        app.use(alarmsApi.app());
        server = await new Promise(resolve => {
            const s = app.listen(0, '127.0.0.1', () => resolve(s));
        });
    });

    afterEach(done => {
        sinon.restore();
        server.close(done);
    });

    const ackLines = () => info.getCalls().map(c => c.args[0]).filter(msg => String(msg).startsWith('alarm ack:'));

    it('acknowledges and logs who acknowledged which alarm from which page', async () => {
        const res = await postRequest(server, '/api/alarmack', { params: 'press-force^~^highhigh', source: 'tablet-alarms' });

        expect(res.statusCode).to.equal(200);
        expect(runtime.alarmsMgr.setAlarmAck.calledWith('press-force^~^highhigh', 'operator-7', 1)).to.be.true;
        expect(ackLines()).to.deep.equal(['alarm ack: press-force^~^highhigh user=operator-7 source=tablet-alarms']);
    });

    it('logs an unknown source for callers that send none or an unsafe one', async () => {
        await postRequest(server, '/api/alarmack', { params: null });
        await postRequest(server, '/api/alarmack', { params: 'a^~^high', source: 'x\nfake line' });

        expect(ackLines()).to.deep.equal(['alarm ack: all user=operator-7 source=-', 'alarm ack: a^~^high user=operator-7 source=-']);
    });

    it('does not log when nothing was acknowledged', async () => {
        runtime.alarmsMgr.setAlarmAck.resolves(false);

        const res = await postRequest(server, '/api/alarmack', { params: 'gone^~^high', source: 'tablet-alarms' });

        expect(res.statusCode).to.equal(200);
        expect(ackLines()).to.deep.equal([]);
    });

    it('does not log a refused acknowledgement', async () => {
        runtime.alarmsMgr.setAlarmAck.rejects({ code: 401, message: 'Unauthorized!' });

        const res = await postRequest(server, '/api/alarmack', { params: 'locked^~^highhigh', source: 'tablet-alarms' });

        expect(res.statusCode).to.equal(401);
        expect(ackLines()).to.deep.equal([]);
    });
});
