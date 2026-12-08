const http = require("node:http");
const net = require("node:net");
const { spawn } = require("node:child_process");
const { createHash, timingSafeEqual } = require("node:crypto");
const { StringDecoder } = require("node:string_decoder");

const voxlPath = process.env.WINDOWS_DESKTOP_VOXL_PATH;
const knownHostsPath = process.env.WINDOWS_DESKTOP_KNOWN_HOSTS;
const password = process.env.WINDOWS_DESKTOP_PASSWORD;
const voxlPort = 6901;
const autoStopMs = 330 * 60 * 1000;

if (!voxlPath || !knownHostsPath || !password) {
  throw new Error("The verified voxl path, SSH known-hosts file, and desktop password are required.");
}

const voxl = spawn(voxlPath, [
  "--addr=127.0.0.1",
  `--port=${voxlPort}`,
  "--audio-enabled=false",
  "--enable-basic-auth=true",
  "--allowed-hosts=.app.lhr.life",
], {
  env: { ...process.env, VOXL_PASSWORD: password },
  stdio: ["ignore", "pipe", "pipe"],
  windowsHide: true,
});

let ssh;
let server;
let autoStopTimer;
let shuttingDown = false;
let announcePromise;
let tunnelOutput = "";
let tunnelDomain = "";

function logVoxl(stream) {
  const decoder = new StringDecoder("utf8");
  let pending = "";
  const flushLines = () => {
    let newline;
    while ((newline = pending.indexOf("\n")) !== -1) {
      const line = pending.slice(0, newline + 1);
      pending = pending.slice(newline + 1);
      process[stream].write(`[voxl] ${line.replaceAll(password, "[REDACTED]")}`);
    }
  };
  return {
    data: (chunk) => {
      pending += decoder.write(chunk);
      flushLines();
    },
    end: () => {
      pending += decoder.end();
      if (pending) process[stream].write(`[voxl] ${pending.replaceAll(password, "[REDACTED]")}`);
    },
  };
}

for (const stream of ["stdout", "stderr"]) {
  const logger = logVoxl(stream);
  voxl[stream].on("data", logger.data);
  voxl[stream].on("end", logger.end);
}

function finish(exitCode, reason) {
  if (shuttingDown) return;
  shuttingDown = true;
  if (autoStopTimer) clearTimeout(autoStopTimer);
  if (reason) console.log(reason);
  if (ssh && ssh.exitCode === null) ssh.kill();
  if (voxl.exitCode === null) voxl.kill();
  if (server?.listening) {
    server.close(() => {
      process.exitCode = exitCode;
    });
  } else {
    process.exitCode = exitCode;
  }
}

function waitForHttp(url, child, label, attempts = 60) {
  return (async () => {
    let lastError = "no successful response";
    for (let attempt = 0; attempt < attempts; attempt++) {
      if (child.exitCode !== null) {
        throw new Error(`${label} exited with code ${child.exitCode}.`);
      }
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
        if (response.ok) {
          await response.body?.cancel();
          return;
        }
        lastError = `HTTP ${response.status}`;
        await response.body?.cancel();
      } catch (error) {
        lastError = error.message;
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    throw new Error(`${label} did not become ready: ${lastError}`);
  })();
}

function proxyRequest(request, response) {
  const requestUrl = new URL(request.url, "http://localhost");
  if (request.method === "GET" && (requestUrl.pathname === "/x" || requestUrl.pathname === "/x/")) {
    const authorization = request.headers.authorization;
    const match = typeof authorization === "string" && authorization.match(/^Basic\s+([A-Za-z0-9+/]+={0,2})$/i);
    const supplied = match ? Buffer.from(match[1], "base64").toString("utf8") : "";
    const separator = supplied.indexOf(":");
    const suppliedPassword = separator < 0 ? "" : supplied.slice(separator + 1);
    const actualDigest = createHash("sha256").update(suppliedPassword).digest();
    const expectedDigest = createHash("sha256").update(password).digest();
    if (separator < 0 || !timingSafeEqual(actualDigest, expectedDigest)) {
      response.writeHead(401, {
        "www-authenticate": 'Basic realm="Windows Desktop"',
        "content-type": "text/plain; charset=utf-8",
      });
      response.end("Authentication required.");
      return;
    }
    response.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
    response.end("Stopping the Windows desktop session.");
    setTimeout(() => finish(0, "Desktop stopped by request."), 100);
    return;
  }

  const upstream = http.request({
    hostname: "127.0.0.1",
    port: voxlPort,
    path: request.url,
    method: request.method,
    headers: request.headers,
  }, (upstreamResponse) => {
    response.writeHead(upstreamResponse.statusCode, upstreamResponse.headers);
    upstreamResponse.pipe(response);
  });
  upstream.on("error", (error) => {
    if (!response.headersSent) {
      response.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
    }
    response.end(`Desktop proxy failed: ${error.message}`);
  });
  request.pipe(upstream);
}

function proxyUpgrade(request, client, head) {
  const upstream = net.connect(voxlPort, "127.0.0.1", () => {
    const headerLines = [];
    for (let index = 0; index < request.rawHeaders.length; index += 2) {
      headerLines.push(`${request.rawHeaders[index]}: ${request.rawHeaders[index + 1]}`);
    }
    upstream.write(
      `${request.method} ${request.url} HTTP/${request.httpVersion}\r\n${headerLines.join("\r\n")}\r\n\r\n`,
    );
    if (head.length) upstream.write(head);
    client.pipe(upstream);
    upstream.pipe(client);
  });
  upstream.on("error", () => client.destroy());
  client.on("error", () => upstream.destroy());
}

async function publishLink(domain) {
  if (announcePromise) return announcePromise;
  announcePromise = (async () => {
    const healthUrl = `https://${domain}/healthz`;
    await waitForHttp(healthUrl, ssh, "localhost.run tunnel");
    console.log(`Windows desktop: https://${domain}/`);
    console.log("Enter the WINDOWS_DESKTOP_PASSWORD when prompted by the browser.");
    console.log("Stop the session by opening /x or /x/ in the address bar.");
  })();
  try {
    await announcePromise;
  } catch (error) {
    finish(1, error.message);
  }
}

async function main() {
  await waitForHttp(`http://127.0.0.1:${voxlPort}/healthz`, voxl, "voxl");
  server = http.createServer(proxyRequest);
  server.on("upgrade", proxyUpgrade);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const proxyPort = server.address().port;
  ssh = spawn("ssh.exe", [
    "-T",
    "-o", "BatchMode=yes",
    "-o", "ConnectTimeout=15",
    "-o", "ExitOnForwardFailure=yes",
    "-o", "ServerAliveInterval=30",
    "-o", "ServerAliveCountMax=3",
    "-o", "StrictHostKeyChecking=yes",
    "-o", `UserKnownHostsFile=${knownHostsPath.replaceAll("\\", "/")}`,
    "-R", `80:127.0.0.1:${proxyPort}`,
    "nokey@localhost.run",
  ], {
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });

  const readTunnelOutput = (chunk) => {
    const text = chunk.toString();
    tunnelOutput = (tunnelOutput + text).slice(-8192);
    const match = tunnelOutput.match(/https:\/\/([a-z0-9-]+\.app\.lhr\.life)\b/i);
    if (match && !tunnelDomain) {
      tunnelDomain = match[1];
      void publishLink(tunnelDomain);
    }
    process.stdout.write(`[localhost.run] ${text}`);
  };
  ssh.stdout.on("data", readTunnelOutput);
  ssh.stderr.on("data", readTunnelOutput);
  ssh.on("error", (error) => finish(1, `Could not start SSH tunnel: ${error.message}`));
  ssh.on("exit", (code) => {
    if (!shuttingDown) {
      finish(1, `localhost.run tunnel exited unexpectedly with code ${code}.`);
    }
  });

  autoStopTimer = setTimeout(
    () => finish(0, "Automatically stopping the desktop before the GitHub runner time limit."),
    autoStopMs,
  );
  autoStopTimer.unref();
}

voxl.on("error", (error) => finish(1, `Could not start voxl: ${error.message}`));
voxl.on("exit", (code) => {
  if (!shuttingDown) finish(1, `voxl exited unexpectedly with code ${code}.`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => finish(1, `Received ${signal}; stopping the desktop.`));
}

main().catch((error) => finish(1, error.message));
