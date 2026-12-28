// Run with node --experimental-strip-types test/pi-tmux-layout.mjs (Node 22.15+).
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// Resolve the host packages from the installed Pi CLI without adding repo dependencies.
const pi = pathToFileURL(realpathSync(execFileSync('which', ['pi'], { encoding: 'utf8' }).trim())).href;
registerHooks({
	resolve(id, context, next) {
		const host = id.startsWith('@earendil-works/') || id === 'typebox';
		return next(id, host ? { ...context, parentURL: pi } : context);
	},
});
const { default: extension } = await import('../pi/extensions/tmux.ts');
const dir = mkdtempSync(join(tmpdir(), 'pi-tmux-'));
const socket = join(dir, 'socket');
const run = (...args) => spawnSync('tmux', ['-S', socket, ...args], { encoding: 'utf8' });
function tmux(...args) {
	const result = run(...args);
	assert.equal(result.status, 0, result.stderr);
	return result.stdout.trim();
}
const field = (id, format) => tmux('display-message', '-p', '-t', id, format);
const geometry = '#{pane_width}x#{pane_height} #{pane_left},#{pane_top}';
try {
	process.env.SHELL = '/bin/sh';
	const manual = tmux('-f', '/dev/null', 'new-session', '-d', '-P', '-F', '#{pane_id}', 'sleep 60');
	tmux('set-option', 'status', 'off');
	tmux('resize-window', '-x', '209', '-y', '52');
	const pane = tmux('split-window', '-h', '-P', '-F', '#{pane_id}', 'sleep 60');
	process.env.TMUX = `${socket},0,0`;
	process.env.TMUX_PANE = pane;
	const tools = {};
	const events = {};
	extension({
		on(name, handler) { events[name] = handler; }, registerCommand() {},
		registerTool(t) { tools[t.name] = t; },
		async exec(cmd, args) {
			assert.equal(cmd, 'tmux');
			const { stdout, stderr, status } = run(...args);
			return { stdout, stderr, code: status };
		},
	});
	const call = (name, args) => tools[name].execute('test', args, undefined, undefined, { cwd: dir });
	async function start(name, placement, command = 'sleep 60', keepOpen = false) {
		const result = await call('tmux_start', { name, placement, command, keepOpen });
		return result.details.pane;
	}
	const sizes = () => tmux('list-panes', '-t', pane, '-F', '#{pane_width}x#{pane_height}').split('\n');
	// A successful task stays available until read, then closes at settlement.
	const settle = (aborted = false) => events.agent_settled({ aborted });
	const read = name => call('tmux_read', { name });
	const exists = id => field(id, '#{pane_id}') === id;
	const success = await start('short', 'smart', 'echo captured');
	const failure = await start('failed', 'window', 'exit 2');
	const kept = await start('kept', 'window', 'echo persistent', true);
	const live = await start('live', 'window');
	await settle();
	assert.ok(exists(success));
	assert.match((await read('short')).content[0].text, /exited 0[\s\S]*captured/);
	assert.match((await read('failed')).content[0].text, /exited 2/);
	await read('kept');
	await read('live');
	await settle(true);
	assert.ok(exists(success));
	await read('short');
	tmux('select-pane', '-t', success);
	await settle();
	assert.ok(exists(success));
	tmux('select-pane', '-t', pane);
	await read('short');
	await call('tmux_restart', { name: 'short' });
	await settle();
	assert.ok(exists(success));
	const unread = await start('unread', 'window', 'echo waiting');
	const otherOwner = await start('foreign', 'window', 'echo foreign');
	const separate = await start('separate', 'window', 'echo finished');
	await read('foreign');
	tmux('set-option', '-p', '-t', otherOwner, '@pi_service_owner', '%999');
	await read('short');
	tmux('copy-mode', '-t', success);
	await settle();
	assert.ok(exists(success));
	tmux('send-keys', '-t', success, '-X', 'cancel');
	await read('short');
	await read('separate');
	await settle();
	assert.ok(!exists(success) && !exists(separate));
	for (const id of [failure, kept, live, unread, otherOwner]) {
		assert.ok(exists(id));
		tmux('kill-pane', '-t', id);
	}
	const services = [];
	for (let i = 1; i <= 5; i++) {
		services.push(await start(`s${i}`));
		assert.equal(field(manual, geometry), '104x52 0,0');
		assert.equal(field(pane, '#{pane_active} #{window_active}'), '1 1');
		if (i === 4) assert.deepEqual(sizes(), ['104x52', '52x26', '52x25', '51x17', '51x17', '51x16']);
	}
	assert.deepEqual(sizes(), ['104x52', '52x17', '52x17', '52x16', '51x17', '51x17', '51x16']);
	assert.equal(field(await start('overflow'), '#{window_name}'), 'overflow');
	assert.equal(field(pane, '#{window_active}'), '1');
	for (const id of services) tmux('kill-pane', '-t', id);
	assert.deepEqual(sizes(), ['104x52', '104x52']);

	// A different owner's service must keep its geometry.
	const other = await start('other', 'window');
	tmux('set-option', '-p', '-t', other, '@pi_service_owner', '%999');
	const before = field(other, geometry);
	const local = await start('local');
	assert.equal(field(other, geometry), before);
	assert.equal(field(await start('full', 'window'), '#{window_name}'), 'full');
	tmux('resize-pane', '-Z', '-t', pane);
	assert.equal(field(await start('zoom', 'window'), '#{window_name}'), 'zoom');
	assert.equal(field(pane, '#{window_zoomed_flag}'), '1');
	tmux('resize-pane', '-Z', '-t', pane);
	for (const id of [other, local, manual]) tmux('kill-pane', '-t', id);
	assert.deepEqual(sizes(), ['209x52']);
	const side = await start('side');
	assert.deepEqual(sizes(), ['104x52', '104x52']);
	const middle = tmux('split-window', '-d', '-h', '-P', '-F', '#{pane_id}', '-t', pane, 'sleep 60');
	const middleBefore = field(middle, geometry);
	tmux('select-pane', '-t', middle);
	await start('stacked');
	await start('balanced');
	assert.equal(field(middle, geometry), middleBefore);
	assert.equal(field(middle, '#{pane_active}'), '1');
	assert.equal(field(side, geometry), '52x52 105,0');
	assert.deepEqual(sizes(), ['52x52', '51x52', '52x52', '51x26', '51x25']);
	console.log('Pi tmux layout and cleanup checks passed');
} finally {
	run('kill-server');
	rmSync(dir, { recursive: true });
}
