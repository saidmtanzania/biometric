const morgan = require("morgan");

const colors = {
	blue: "\x1b[34m",
	cyan: "\x1b[36m",
	dim: "\x1b[2m",
	green: "\x1b[32m",
	magenta: "\x1b[35m",
	red: "\x1b[31m",
	reset: "\x1b[0m",
	yellow: "\x1b[33m",
};

function colorize(color, value) {
	return `${color}${value}${colors.reset}`;
}

function colorizeMethod(method) {
	if (method === "GET") return colorize(colors.green, method);
	if (method === "POST") return colorize(colors.cyan, method);
	if (method === "PUT" || method === "PATCH") return colorize(colors.yellow, method);
	if (method === "DELETE") return colorize(colors.red, method);

	return colorize(colors.magenta, method);
}

function colorizeStatus(status) {
	const statusCode = Number(status);

	if (statusCode >= 500) return colorize(colors.red, status);
	if (statusCode >= 400) return colorize(colors.yellow, status);
	if (statusCode >= 300) return colorize(colors.cyan, status);
	if (statusCode >= 200) return colorize(colors.green, status);

	return status;
}

function formatBody(value) {
	if (!value || (typeof value === "object" && Object.keys(value).length === 0)) {
		return "-";
	}

	const body = typeof value === "string" ? value : JSON.stringify(value);
	return body.length > 1000 ? `${body.slice(0, 1000)}...[truncated]` : body;
}

morgan.token("req-body", (req) => formatBody(req.body));
morgan.token("res-body", (req, res) => formatBody(res.locals.responseBody));
morgan.token("req-headers", (req) => formatBody(req.headers));

const terminalLogStream = {
	write(message) {
		console.log(message.trimEnd());
	},
};

const morganLogger = morgan((tokens, req, res) => {
	const method = tokens.method(req, res);
	const status = tokens.status(req, res) || "-";
	const responseTime = tokens["response-time"](req, res) || "-";

	return [
		colorize(colors.dim, tokens.date(req, res, "iso")),
		colorize(colors.cyan, tokens["remote-addr"](req, res)),
		`"${colorizeMethod(method)} ${colorize(colors.blue, tokens.url(req, res))} HTTP/${tokens["http-version"](req, res)}"`,
		colorizeStatus(status),
		colorize(colors.dim, tokens.res(req, res, "content-length") || "-"),
		"-",
		`${colorize(colors.yellow, responseTime)} ms`,
		`ref="${tokens.referrer(req, res) || "-"}"`,
		`ua="${tokens["user-agent"](req, res) || "-"}"`,
		`headers=${colorize(colors.dim, tokens["req-headers"](req, res))}`,
		`req-body=${colorize(colors.magenta, tokens["req-body"](req, res))}`,
		`res-body=${colorize(colors.green, tokens["res-body"](req, res))}`,
	].join(" ");
}, { stream: terminalLogStream });

function requestLogger(req, res, next) {
	const originalSend = res.send.bind(res);

	res.send = (body) => {
		res.locals.responseBody = body;
		return originalSend(body);
	};

	return morganLogger(req, res, next);
}

module.exports = { requestLogger };