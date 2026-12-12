// Locate this pi instance and start foreground services in its tmux session.
import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import { StringEnum } from "@earendil-works/pi-ai";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";

const location = "#{session_name}:#{window_index}.#{pane_index} (window #{window_name}, #{window_id}, pane #{pane_id})";

export default function tmuxServices(pi: ExtensionAPI) {
	const pane = process.env.TMUX_PANE ?? "";
	if (!process.env.TMUX || !/^%\d+$/.test(pane)) return;

	async function tmux(args: string[], signal?: AbortSignal) {
		const result = await pi.exec("tmux", args, { signal, timeout: 3000, maxBuffer: 65536 });
		if (result.code !== 0) throw new Error(result.stderr.trim() || `tmux ${args[0]} exited with ${result.code}`);
		return result.stdout.trimEnd();
	}

	async function locate(signal?: AbortSignal) {
		const output = await tmux(["display-message", "-p", "-t", pane, `#{pane_id}\t#{session_id}\t${location}`], signal);
		const [id, session, address] = output.split("\t");
		if (id !== pane || !/^\$\d+$/.test(session)) throw new Error("Pi's original tmux pane is unavailable.");
		return { session, address };
	}

	pi.on("before_agent_start", async (event) => {
		try {
			const { address } = await locate();
			event.systemPromptOptions.sections.tmux_location = `Pi is running in ${JSON.stringify(address)}.`;
		} catch {
			event.systemPromptOptions.sections.tmux_location = "Pi's tmux location is currently unavailable.";
		}
	});

	pi.registerTool({
		name: "tmux_start",
		label: "Start in tmux",
		description: "Start a foreground service in a new window or a pane to the right of Pi. Keep focus where it is and return the tmux address.",
		promptSnippet: "Launch an interactive service in Pi's tmux session",
		promptGuidelines: ["Use tmux_start for requested services and watchers. Default to a named window. Use right for a side-by-side launch. Report the returned location and verify readiness separately when needed."],
		parameters: Type.Object({
			name: Type.String({ pattern: "^[A-Za-z0-9_-]+$", description: "Short service name, e.g. torigo-web" }),
			command: Type.String({ minLength: 1, pattern: "^[^\\x00-\\x1f\\x7f]+$", description: "One line to run in the foreground in the new shell" }),
			cwd: Type.Optional(Type.String({ description: "Service directory, relative to Pi's working directory or absolute" })),
			placement: Type.Optional(StringEnum(["window", "right"] as const)),
		}),
		executionMode: "sequential",
		async execute(_id, { name, command, cwd, placement = "window" }, signal, _onUpdate, ctx) {
			const { session } = await locate(signal);
			const directory = resolve(ctx.cwd, cwd ?? ".");
			if (!(await stat(directory)).isDirectory()) throw new Error(`Not a directory: ${directory}`);
			const matches = await tmux(["list-panes", "-s", "-t", `${session}:`, "-f",
				`#{||:#{==:#{window_name},${name}},#{==:#{@pi_service},${name}}}`, "-F", location], signal);
			if (matches) throw new Error(`Name already in use at ${matches}. Inspect the existing service before starting another.`);

			const args = placement === "right" ? ["split-window", "-h", "-t", pane] : ["new-window", "-n", name, "-t", `${session}:`];
			// tmux expands formats in -c. Escape literal hashes in filesystem paths.
			const target = await tmux([...args, "-d", "-P", "-F", "#{pane_id}", "-c", directory.replaceAll("#", "##"),
				"--", process.env.SHELL || "/bin/sh", "-i"], signal);
			try {
				await tmux(["set-option", "-p", "-t", target, "@pi_service", name], signal);
				// A trailing space keeps a shell semicolon literal to tmux's command parser.
				await tmux(["send-keys", "-t", target, "-l", "--", `${command} `], signal);
				await tmux(["send-keys", "-t", target, "Enter"], signal);
			} catch (error) {
				throw new Error(`Created pane ${target}. Check it before retrying: ${error}`);
			}
			const address = await tmux(["display-message", "-p", "-t", target, location]);
			return { content: [{ type: "text", text: `Submitted ${name} in ${address}.` }], details: { name, pane: target, address } };
		},
	});
}
