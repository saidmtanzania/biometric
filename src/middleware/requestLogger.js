function formatBody(value) {
	if (!value || (typeof value === "object" && Object.keys(value).length === 0)) {
		return "";
	}

	const body = typeof value === "string" ? value : JSON.stringify(value);
	return body.length > 1000 ? `${body.slice(0, 1000)}...[truncated]` : body;
}

function requestLogger(req, res, next) {
	const startedAt = process.hrtime.bigint();
	const originalSend = res.send.bind(res);
	let responseBody = "";

	res.send = (body) => {
		responseBody = body;
		return originalSend(body);
	};

	const requestBody = formatBody(req.body);
	console.log(
		`[incoming] ${req.method} ${req.originalUrl} from ${req.ip}${requestBody ? ` body=${requestBody}` : ""}`,
	);

	res.on("finish", () => {
		const durationMs = Number(process.hrtime.bigint() - startedAt) / 1000000;
		const outgoingBody = formatBody(responseBody);

		console.log(
			`[outgoing] ${req.method} ${req.originalUrl} status=${res.statusCode} duration=${durationMs.toFixed(1)}ms${outgoingBody ? ` body=${outgoingBody}` : ""}`,
		);
	});

	next();
}

module.exports = { requestLogger };