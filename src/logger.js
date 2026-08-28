const fs = require('fs');
const path = require('path');

let logStream = null;
let logFilePath = null;
let latestLogPath = null;

function formatPayload(payload) {
  if (payload === undefined) {
    return '';
  }
  if (typeof payload === 'string') {
    return payload;
  }
  try {
    return JSON.stringify(payload);
  } catch {
    return String(payload);
  }
}

function writeLine(line, sync = false) {
  if (logStream) {
    if (sync) {
      logStream.write(line);
      if (typeof logStream.fd === 'number') {
        fs.fsyncSync(logStream.fd);
      }
    } else {
      logStream.write(line);
    }
  }

  if (latestLogPath) {
    try {
      fs.appendFileSync(latestLogPath, line);
    } catch {
      // ignore
    }
  }

  console.log(line.trimEnd());
}

function initLogger(app) {
  const logDir = path.join(app.getPath('userData'), 'logs');
  fs.mkdirSync(logDir, { recursive: true });

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  logFilePath = path.join(logDir, `navigation-${stamp}.log`);
  latestLogPath = path.join(logDir, 'navigation-latest.log');

  fs.writeFileSync(latestLogPath, '');
  logStream = fs.createWriteStream(logFilePath, { flags: 'a' });

  log('logger', 'Log file created', {
    path: logFilePath,
    latest: latestLogPath,
  });

  return logFilePath;
}

function log(event, message, payload, sync = false) {
  const line = `[${new Date().toISOString()}] [${event}] ${message}${
    payload !== undefined ? ` ${formatPayload(payload)}` : ''
  }\n`;
  writeLine(line, sync);
}

function logCritical(event, message, payload) {
  log(event, message, payload, true);
}

function getLogFilePath() {
  return latestLogPath || logFilePath;
}

function closeLogger() {
  if (logStream) {
    logStream.end();
    logStream = null;
  }
}

module.exports = {
  initLogger,
  log,
  logCritical,
  getLogFilePath,
  closeLogger,
};
