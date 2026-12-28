// Locate this pi instance and manage foreground services in its tmux session.
import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import { truncateTail, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { StringEnum } from "@earendil-works/pi-ai";
import { Type } from "typebox";

const location = "#{session_name}:#{window_index}.#{pane_index} (window #{window_name}, #{window_id}, pane #{pane_id})";
const serviceNamePattern = "^[A-Za-z0-9_-]+$";
const keyPattern = "^[^\\s;{}\\x00-\\x1f\\x7f]+$";
const maxCapturedBytes = 50 * 1024;

type Region = {
	width: number;
	height: number;
	x: number;
	y: number;
	start: number;
	end: number;
	ids: string[];
};

// A tmux layout is a tree of side-by-side {...} and stacked [...] cells.
// Keep the original text outside each contiguous group of owned siblings.
function managedRegions(layout: string, owned: Set<string>) {
	const regions: Region[] = [];
	const header = /(\d+)x(\d+),(\d+),(\d+)(?:,(\d+)|[\[{])/y;
	let cursor = 5; // Skip the four-digit checksum and comma.
	function readCell(): Region {
		const start = cursor;
		header.lastIndex = start;
		const match = header.exec(layout);
		if (!match) throw new Error("Unsupported tmux layout.");
		cursor = header.lastIndex;
		const [, width, height, x, y, id] = match;
		const cell: Region = { width: +width, height: +height, x: +x, y: +y, start, end: cursor, ids: [] };
		if (id !== undefined) {
			if (owned.has(`%${id}`)) cell.ids.push(id);
			return cell;
		}

		const groups: Region[] = [];
		let group: Region | undefined;
		let allOwned = true;
		do {
			const child = readCell();
			if (!child.ids.length) {
				allOwned = false;
				group = undefined;
			} else if (!group) {
				group = child;
				groups.push(group);
			} else {
				group.width = child.x + child.width - group.x;
				group.height = child.y + child.height - group.y;
				group.end = child.end;
				group.ids.push(...child.ids);
			}
		} while (layout[cursor++] === ",");
		cell.end = cursor;
		// Replace a fully owned container as a whole, never just its children.
		if (allOwned && group) cell.ids = group.ids;
		else regions.push(...groups);
		return cell;
	}
	const root = readCell();
	if (root.ids.length) return [root];
	return regions.sort((a, b) => b.width * b.height - a.width * a.height);
}

function gridColumns({ width, height }: Region, count: number) {
	// Each cell needs 48 columns, 14 rows and a divider between neighbors.
	const maxRows = Math.floor((height + 1) / 15);
	const maxCols = Math.min(count, Math.floor((width + 1) / 49));
	if (count > maxRows * maxCols) return 0;
	const ideal = Math.round(Math.sqrt(count * width / (2 * height)));
	return Math.min(maxCols, Math.max(Math.ceil(count / maxRows), ideal));
}

function balancedLayout(layout: string, region: Region, columns: number) {
	const { width, height, x, y, ids } = region;
	const size = (total: number, count: number, index: number) =>
		Math.floor((total + 1) / count) - 1 + (index < (total + 1) % count ? 1 : 0);
	let left = x;
	let next = 0;
	const cells = Array.from({ length: columns }, (_, col) => {
		const w = size(width, columns, col);
		// Put fewer panes in the first columns so Pi normally gets more rows.
		const rows = Math.floor((ids.length - next) / (columns - col));
		let top = y;
		const leaves = Array.from({ length: rows }, (_, row) => {
			const h = size(height, rows, row);
			const leaf = `${w}x${h},${left},${top},${ids[next++]}`;
			top += h + 1;
			return leaf;
		});
		const cell = rows === 1 ? leaves[0] : `${w}x${height},${left},${y}[${leaves.join(",")}]`;
		left += w + 1;
		return cell;
	});
	const grid = columns === 1 ? cells[0] : `${width}x${height},${x},${y}{${cells.join(",")}}`;
	const body = layout.slice(5, region.start) + grid + layout.slice(region.end);
	// tmux checks a rotating 16-bit sum before accepting a custom layout.
	let sum = 0;
	for (const char of body) sum = (((sum >> 1) | (sum << 15)) + char.charCodeAt(0)) & 0xffff;
	return `${sum.toString(16).padStart(4, "0")},${body}`;
}

type ServiceInfo = {
	name: string;
	pane: string;
	address: string;
	windowId: string;
	windowIndex: string;
	windowName: string;
	paneIndex: string;
	currentCommand: string;
	cwd: string;
	command: string;
	dead: boolean;
};

export default function tmuxServices(pi: ExtensionAPI) {
	const pane = process.env.TMUX_PANE ?? "";
	if (!process.env.TMUX || !/^%\d+$/.test(pane)) return;

	async function tmux(args: string[], signal?: AbortSignal) {
		const result = await pi.exec("tmux", args, { signal, timeout: 3000, maxBuffer: 256 * 1024 });
		if (result.code !== 0) {
			throw new Error(result.stderr.trim() || `tmux ${args[0]} exited with ${result.code}`);
		}
		return result.stdout.trimEnd();
	}

	async function tmuxValue(target: string, format: string, signal?: AbortSignal) {
		return tmux(["display-message", "-p", "-t", target, format], signal);
	}

	async function locate(signal?: AbortSignal) {
		const [id, session, address] = await Promise.all([
			tmuxValue(pane, "#{pane_id}", signal),
			tmuxValue(pane, "#{session_id}", signal),
			tmuxValue(pane, location, signal),
		]);
		if (id !== pane || !/^\$\d+$/.test(session)) {
			throw new Error("Pi's original tmux pane is unavailable.");
		}
		return { session, address };
	}

	async function smartSplit(signal?: AbortSignal) {
		const snapshot = await tmux([
			"list-panes", "-t", pane, "-F", "#{pane_id} #{pane_dead} #{@pi_service_owner}",
			";", "display-message", "-p", "-t", pane, "#{window_zoomed_flag} #{window_layout}",
		], signal);
		const lines = snapshot.split("\n");
		const [zoomed, layout] = lines.pop()!.split(" ");
		if (zoomed === "1") return undefined;
		const owned = new Set<string>();
		for (const line of lines) {
			const [id, dead, owner] = line.split(" ");
			if (dead === "0" && (id === pane || owner === pane)) owned.add(id);
		}
		for (const region of managedRegions(layout, owned)) {
			const columns = gridColumns(region, region.ids.length + 1);
			if (!columns) continue;
			const last = region.ids[region.ids.length - 1];
			return { owned, region, columns, args: ["split-window", columns > 1 ? "-h" : "-v", "-t", `%${last}`] };
		}
	}

	async function listServicePanes(session: string, signal?: AbortSignal) {
		const output = await tmux(["list-panes", "-s", "-t", `${session}:`, "-F", "#{pane_id}"], signal);
		const paneIds = output ? output.split("\n") : [];
		const services = await Promise.all(
			paneIds.map(async (servicePane) => {
				const name = await tmuxValue(servicePane, "#{@pi_service}", signal);
				return name ? { pane: servicePane, name } : undefined;
			}),
		);
		return services.filter((service): service is { pane: string; name: string } => service !== undefined);
	}

	async function getServiceInfo(servicePane: string, name: string, signal?: AbortSignal): Promise<ServiceInfo> {
		const [paneId, sessionId, windowId, windowIndex, windowName, paneIndex, currentCommand, deadValue, cwd, command, address] = await Promise.all([
			tmuxValue(servicePane, "#{pane_id}", signal),
			tmuxValue(servicePane, "#{session_id}", signal),
			tmuxValue(servicePane, "#{window_id}", signal),
			tmuxValue(servicePane, "#{window_index}", signal),
			tmuxValue(servicePane, "#{window_name}", signal),
			tmuxValue(servicePane, "#{pane_index}", signal),
			tmuxValue(servicePane, "#{pane_current_command}", signal),
			tmuxValue(servicePane, "#{pane_dead}", signal),
			tmuxValue(servicePane, "#{?pane_dead,#{pane_start_path},#{pane_current_path}}", signal),
			tmuxValue(servicePane, "#{@pi_service_command}", signal),
			tmuxValue(servicePane, location, signal),
		]);
		if (paneId !== servicePane || !sessionId) {
			throw new Error(`Service pane ${servicePane} disappeared.`);
		}
		return {
			name,
			pane: servicePane,
			address,
			windowId,
			windowIndex,
			windowName,
			paneIndex,
			currentCommand,
			cwd,
			command,
			dead: deadValue === "1",
		};
	}

	async function listServices(signal?: AbortSignal) {
		const { session } = await locate(signal);
		const panes = await listServicePanes(session, signal);
		return Promise.all(panes.map(({ pane: servicePane, name }) => getServiceInfo(servicePane, name, signal)));
	}

	async function findService(name: string, signal?: AbortSignal) {
		const services = await listServices(signal);
		const service = services.find((item) => item.name === name);
		if (!service) {
			throw new Error(`No Pi-managed tmux service named '${name}'. Use tmux_list to see the available services.`);
		}
		return service;
	}

	async function sendLiteral(servicePane: string, text: string, signal?: AbortSignal) {
		if (text.length === 0) return;
		// tmux drops a trailing semicolon while parsing send-keys arguments.
		const safeText = text.endsWith(";") ? `${text} ` : text;
		await tmux(["send-keys", "-t", servicePane, "-l", "--", safeText], signal);
	}

	// Only collect successful jobs whose final output this Pi read during this run.
	const completed = new Map<string, string>();
	pi.on("agent_settled", async (event) => {
		const pending = [...completed];
		completed.clear();
		if (event.aborted) return;
		for (const [id, pid] of pending) {
			// Check ownership, process and focus again inside tmux before removal.
			const safe = [
				`#{==:#{@pi_service_owner},${pane}}`, "#{@pi_temporary}", `#{==:#{pane_pid},${pid}}`,
				"#{pane_dead}", "#{==:#{pane_dead_status},0}", "#{==:#{pane_in_mode},0}",
				"#{==:#{&&:#{pane_active},#{window_active_sessions}},0}",
			].reduce((a, b) => `#{&&:${a},${b}}`);
			await tmux(["if-shell", "-F", "-t", id, safe, `kill-pane -t ${id}`]).catch(() => undefined);
		}
	});

	async function launch(id: string, cwd: string, command: string, temporary: boolean, signal?: AbortSignal) {
		completed.delete(id);
		// The command must own the shell's exit status. A trailing space protects a final semicolon from tmux.
		const shell = process.env.SHELL || "/bin/sh";
		await tmux(["respawn-pane", "-k", "-t", id, "-c", cwd.replaceAll("#", "##"), "--",
			shell, ...(temporary ? ["-ic", `${command} `] : ["-i"])], signal);
		if (!temporary) {
			await sendLiteral(id, command, signal);
			await tmux(["send-keys", "-t", id, "Enter"], signal);
		}
	}

	pi.on("before_agent_start", async (event) => {
		try {
			const { address } = await locate();
			event.systemPromptOptions.sections.tmux_location = `Pi is running in ${JSON.stringify(address)}.`;
		} catch {
			event.systemPromptOptions.sections.tmux_location = "Pi's tmux location is currently unavailable.";
		}
	});

	pi.registerCommand("tmux", {
		description: "Show Pi's tmux location and managed services",
		handler: async (_args, ctx) => {
			const { address } = await locate();
			const services = await listServices();
			const serviceText = services.length === 0
				? "No managed services."
				: services.map((service) => `${service.name} at ${service.address}${service.dead ? " (dead)" : ""}`).join("\n");
			ctx.ui.notify(`Pi: ${address}\n${serviceText}`, "info");
		},
	});

	pi.registerTool({
		name: "tmux_info",
		label: "tmux Info",
		description: "Show Pi's current tmux session, window, pane and managed services.",
		promptSnippet: "Inspect Pi's tmux location and managed services",
		parameters: Type.Object({}),
		annotations: { readOnlyHint: true, idempotentHint: true },
		async execute() {
			const { address } = await locate();
			const services = await listServices();
			const text = services.length === 0
				? `Pi is at ${address}. No managed services.`
				: `Pi is at ${address}.\n${services.map((service) => `- ${service.name}: ${service.address}${service.dead ? " (dead)" : ""}`).join("\n")}`;
			return { content: [{ type: "text", text }], details: { address, services } };
		},
	});

	pi.registerTool({
		name: "tmux_list",
		label: "List tmux Services",
		description: "List foreground services started by Pi in its current tmux session.",
		promptSnippet: "List visible services managed by Pi in tmux",
		parameters: Type.Object({}),
		annotations: { readOnlyHint: true, idempotentHint: true },
		async execute() {
			const services = await listServices();
			const text = services.length === 0
				? "No Pi-managed tmux services are running."
				: services
					.map((service) => `- ${service.name}: ${service.address}, cwd ${service.cwd}, command ${service.currentCommand}${service.dead ? " (dead)" : ""}`)
					.join("\n");
			return { content: [{ type: "text", text }], details: { services } };
		},
	});

	pi.registerTool({
		name: "tmux_start",
		label: "Start in tmux",
		description: "Start a foreground service with a smart split or a new window. Keep focus where it is and return the tmux address.",
		promptSnippet: "Launch an interactive service in Pi's tmux session",
		promptGuidelines: [
			"Use tmux_start for requested services and watchers. It uses smart placement by default and closes successful one-off tasks after Pi reads their output. Set keepOpen for persistent services, watchers and user sessions. Use placement window only when an isolated window is needed. Report the returned location and verify readiness separately when needed.",
		],
		parameters: Type.Object({
			name: Type.String({ pattern: serviceNamePattern, description: "Short service name, e.g. torigo-web" }),
			command: Type.String({ minLength: 1, pattern: "^[^\\x00-\\x1f\\x7f]+$", description: "One line to run in the foreground in the new shell" }),
			cwd: Type.Optional(Type.String({ description: "Service directory, relative to Pi's working directory or absolute" })),
			keepOpen: Type.Optional(Type.Boolean({ description: "Keep the shell open after the command exits. Use for persistent services and interactive sessions." })),
			placement: Type.Optional(StringEnum(["smart", "window"] as const)),
		}),
		annotations: { destructiveHint: true, idempotentHint: false },
		executionMode: "sequential",
		async execute(_id, { name, command, cwd, placement = "smart", keepOpen = false }, signal, _onUpdate, ctx) {
			const { session } = await locate(signal);
			const directory = resolve(ctx.cwd, cwd ?? ".");
			if (!(await stat(directory)).isDirectory()) throw new Error(`Not a directory: ${directory}`);
			const matches = await tmux(
				[
					"list-panes",
					"-s",
					"-t",
					`${session}:`,
					"-f",
					`#{||:#{==:#{window_name},${name}},#{==:#{@pi_service},${name}}}`,
					"-F",
					location,
				],
				signal,
			);
			if (matches) throw new Error(`Name already in use at ${matches}. Inspect the existing service before starting another.`);

			const plan = placement === "smart" ? await smartSplit(signal) : undefined;
			const args = plan?.args ?? ["new-window", "-n", name, "-t", `${session}:`];
			// tmux expands formats in -c. Escape literal hashes in filesystem paths.
			const target = await tmux(
				[
					...args,
					"-d",
					"-P",
					"-F",
					"#{pane_id}",
					"-c",
					directory.replaceAll("#", "##"),
					"--",
					// Keep both new windows and splits alive until output retention is configured.
					"sleep", "30",
				],
				signal,
			);
			try {
				await tmux(["set-option", "-p", "-t", target, "@pi_service_owner", pane], signal);
				await tmux(["set-option", "-p", "-t", target, "@pi_service", name], signal);
				await tmux(["set-option", "-p", "-t", target, "@pi_service_command", command], signal);
				if (plan) {
					const layout = await tmuxValue(target, "#{window_layout}", signal);
					const expected = [...plan.region.ids, target.slice(1)].join(",");
					const region = managedRegions(layout, plan.owned.add(target)).find(r => r.ids.join(",") === expected);
					if (region && gridColumns(region, region.ids.length) === plan.columns) {
						const balanced = balancedLayout(layout, region, plan.columns);
						if (balanced !== layout) {
							await tmux(["if-shell", "-F", "-t", target, `#{==:#{=4:window_layout},${layout.slice(0, 4)}}`,
								`select-layout -t ${target} '${balanced}'`], signal);
						}
					}
				}
				if (!keepOpen) {
					await tmux(["set-option", "-p", "-t", target, "@pi_temporary", "1",
						";", "set-option", "-p", "-t", target, "remain-on-exit", "on",
						";", "set-option", "-p", "-t", target, "remain-on-exit-format", ""], signal);
				}
				await launch(target, directory, command, !keepOpen, signal);
			} catch (error) {
				throw new Error(`Created pane ${target}. Check it before retrying: ${error}`);
			}
			const address = await tmuxValue(target, location, signal);
			return {
				content: [{ type: "text", text: `Started ${name} in ${address}.` }],
				details: { name, pane: target, address, command, cwd: directory },
			};
		},
	});

	pi.registerTool({
		name: "tmux_read",
		label: "Read tmux Service",
		description: "Read recent output from a Pi-managed tmux service. Returns the tail of its visible screen and scrollback.",
		promptSnippet: "Read recent output from a visible tmux service",
		parameters: Type.Object({
			name: Type.String({ pattern: serviceNamePattern }),
			lines: Type.Optional(Type.Integer({ minimum: 1, maximum: 500, description: "Maximum number of recent lines, default 100" })),
		}),
		annotations: { readOnlyHint: true, idempotentHint: true },
		async execute(_id, { name, lines = 100 }, signal) {
			const service = await findService(name, signal);
			const status = service.dead ? await tmuxValue(service.pane,
				"#{pane_dead_status} #{pane_pid} #{@pi_service_owner} #{@pi_temporary}", signal) : "";
			const [exit, pid, owner, temporary] = status.split(" ");
			const output = await tmux(["capture-pane", "-p", "-J", "-S", `-${lines}`, "-t", service.pane], signal);
			const captured = truncateTail(output, { maxLines: lines, maxBytes: maxCapturedBytes });
			if (exit === "0" && owner === pane && temporary === "1" && /^\d+$/.test(pid) && !captured.truncated) {
				completed.set(service.pane, pid);
			}
			const text = `Service ${name} at ${service.address}${service.dead ? ` (exited ${exit || "by signal"})` : ""}\n\n${captured.content}`;
			return {
				content: [{ type: "text", text }],
				details: { name, pane: service.pane, lines: captured.outputLines, truncated: captured.truncated },
			};
		},
	});

	pi.registerTool({
		name: "tmux_send",
		label: "Send to tmux Service",
		description: "Send literal text and/or named tmux keys to a Pi-managed service pane. Use keys such as Enter, Escape, C-c, Up and Down.",
		promptSnippet: "Interact with a visible tmux service by sending text or keys",
		parameters: Type.Object({
			name: Type.String({ pattern: serviceNamePattern }),
			text: Type.Optional(Type.String({ pattern: "^[^\\x00-\\x1f\\x7f]*$" })),
			keys: Type.Optional(Type.Array(Type.String({ pattern: keyPattern }), { maxItems: 16 })),
		}),
		annotations: { destructiveHint: true, idempotentHint: false },
		async execute(_id, { name, text, keys }, signal) {
			if (text === undefined && (keys === undefined || keys.length === 0)) {
				throw new Error("Provide text, keys, or both.");
			}
			const service = await findService(name, signal);
			if (service.dead) throw new Error(`Service '${name}' is in a dead pane.`);
			if (text !== undefined) await sendLiteral(service.pane, text, signal);
			if (keys !== undefined && keys.length > 0) {
				await tmux(["send-keys", "-t", service.pane, "--", ...keys], signal);
			}
			const sent = [
				text === undefined ? "" : `text (${text.length} chars)`,
				keys?.length ? `keys ${keys.join(", ")}` : "",
			].filter(Boolean).join(" and ");
			return {
				content: [{ type: "text", text: `Sent ${sent} to ${name} at ${service.address}.` }],
				details: { name, pane: service.pane, textLength: text?.length ?? 0, keys: keys ?? [] },
			};
		},
	});

	pi.registerTool({
		name: "tmux_stop",
		label: "Stop tmux Service",
		description: "Send Ctrl-C to a Pi-managed foreground service and leave its tmux pane open for inspection.",
		promptSnippet: "Stop a visible tmux service while keeping its pane open",
		parameters: Type.Object({ name: Type.String({ pattern: serviceNamePattern }) }),
		annotations: { destructiveHint: true, idempotentHint: true },
		async execute(_id, { name }, signal) {
			const service = await findService(name, signal);
			if (!service.dead) await tmux(["send-keys", "-t", service.pane, "--", "C-c"], signal);
			const text = service.dead
				? `Service ${name} is already stopped at ${service.address}.`
				: `Sent Ctrl-C to ${name} at ${service.address}. The pane remains open.`;
			return { content: [{ type: "text", text }], details: { name, pane: service.pane, wasDead: service.dead } };
		},
	});

	pi.registerTool({
		name: "tmux_restart",
		label: "Restart tmux Service",
		description: "Restart a Pi-managed service in the same tmux pane, keeping its window, pane and working directory.",
		promptSnippet: "Restart a visible tmux service in place",
		parameters: Type.Object({ name: Type.String({ pattern: serviceNamePattern }) }),
		annotations: { destructiveHint: true, idempotentHint: false },
		async execute(_id, { name }, signal) {
			const service = await findService(name, signal);
			if (!service.command) throw new Error(`Service '${name}' has no stored command. Start it again to enable restart.`);
			const temporary = await tmuxValue(service.pane, "#{@pi_temporary}", signal) === "1";
			await launch(service.pane, service.cwd, service.command, temporary, signal);
			const address = await tmuxValue(service.pane, location, signal);
			return {
				content: [{ type: "text", text: `Restarted ${name} in ${address}.` }],
				details: { name, pane: service.pane, address, command: service.command, cwd: service.cwd },
			};
		},
	});
}
