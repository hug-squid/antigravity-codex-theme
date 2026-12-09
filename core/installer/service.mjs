/**
 * core/installer/service.mjs — Cross-Platform Daemon Service Manager & Clean Migration Helper
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execSync, spawn, spawnSync } from 'node:child_process';
import {
  findRunningDaemonPids,
  getDaemonPidCandidateDirs,
  inspectDaemonPidStatus,
  isPidAlive,
  resolveStableNodeExecPath,
  sleepSync,
  terminateDaemonPids
} from '../shared.mjs';

export const SERVICE_IDS = Object.freeze({
  installDirName: 'codex-theme',
  wrapperFileName: 'antigravity-codex-daemon.mjs',
  pidPrefix: 'ag-codex-daemon-',
  macLabel: 'com.antigravity.codex-theme',
  macLogOut: '/tmp/antigravity-codex-daemon.log',
  macLogErr: '/tmp/antigravity-codex-daemon.err',
  linuxUnit: 'antigravity-codex-theme.service',
  winTaskName: 'AntigravityCodexThemeDaemon',
  winVbsName: 'AntigravityCodexThemeDaemon.vbs'
});

const LEGACY_PID_PREFIXES = ['ag-theme-daemon-', 'ag-codex-daemon-'];
const LEGACY_MAC_LABELS = ['com.antigravity.customfont', 'com.antigravity.theme'];
const LEGACY_EXTRA_PATTERNS = ['theme-patch', 'antigravity-font-daemon.mjs', 'antigravity-codex-daemon.mjs'];

function resolveServiceContext(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const d = opts.deps && typeof opts.deps === 'object' ? opts.deps : {};
  const src = { ...d, ...opts };
  const proc = src.processImpl || src.process || process;
  const osMod = src.osImpl || src.os || os;
  const fsMod = src.fsImpl || src.fs || fs;
  const pathMod = src.pathImpl || src.path || path;
  const platform = src.platform ?? proc.platform ?? process.platform;
  const selfPid = src.selfPid ?? proc.pid ?? process.pid;

  return {
    d,
    fsMod,
    pathMod,
    platform,
    env: src.env ?? proc.env ?? process.env,
    argv: src.argv ?? proc.argv ?? process.argv,
    ppid: src.ppid ?? proc.ppid ?? process.ppid,
    selfPid,
    execPath: src.execPath ?? proc.execPath ?? process.execPath,
    getuidImpl: src.getuidImpl || src.getuid || (typeof proc.getuid === 'function' ? () => proc.getuid() : null),
    homedirImpl: src.homedirImpl || src.homedir || (() => osMod.homedir()),
    tmpdirImpl: src.tmpdirImpl || src.tmpdir || (() => osMod.tmpdir()),
    execSyncImpl: src.execSyncImpl || src.execSync || execSync,
    spawnImpl: src.spawnImpl || src.spawn || spawn,
    spawnSyncImpl: src.spawnSyncImpl || src.spawnSync || spawnSync,
    resolveStableNodeExecPathImpl:
      src.resolveStableNodeExecPathImpl || src.resolveStableNodeExecPath || resolveStableNodeExecPath,
    findRunningDaemonPidsImpl:
      src.findRunningDaemonPidsImpl || src.findRunningDaemonPids || findRunningDaemonPids,
    inspectDaemonPidStatusImpl:
      src.inspectDaemonPidStatusImpl || src.inspectDaemonPidStatus || inspectDaemonPidStatus,
    terminateDaemonPidsImpl:
      src.terminateDaemonPidsImpl || src.terminateDaemonPids || terminateDaemonPids,
    sleepSyncImpl: src.sleepSyncImpl || src.sleepSync || sleepSync,
    isPidAliveImpl: src.isPidAliveImpl || src.isPidAlive || isPidAlive,
    warnImpl: src.warnImpl || src.warn || console.warn,
    excludePids: src.excludePids ?? [selfPid],
    pidDirs: src.pidDirs
  };
}

function bootoutMacLabel(uid, label, { execSyncImpl = execSync, sleepSyncImpl = sleepSync } = {}) {
  try {
    execSyncImpl(`launchctl bootout gui/${uid}/${label} 2>/dev/null || true`);
  } catch {}
  for (let i = 0; i < 12; i += 1) {
    try {
      execSyncImpl(`launchctl print gui/${uid}/${label} >/dev/null 2>&1`);
      sleepSyncImpl(150);
    } catch {
      break;
    }
  }
}

export function stopActiveSystemService(options = {}) {
  const ctx = resolveServiceContext(options);
  if (ctx.platform === 'darwin') {
    const uid = typeof ctx.getuidImpl === 'function' ? ctx.getuidImpl() : 501;
    bootoutMacLabel(uid, SERVICE_IDS.macLabel, {
      execSyncImpl: ctx.execSyncImpl,
      sleepSyncImpl: ctx.sleepSyncImpl
    });
  } else if (ctx.platform === 'linux') {
    try {
      ctx.execSyncImpl(`systemctl --user stop ${SERVICE_IDS.linuxUnit} 2>/dev/null || true`);
    } catch {}
  } else if (ctx.platform === 'win32') {
    try {
      ctx.spawnSyncImpl('schtasks', ['/End', '/TN', SERVICE_IDS.winTaskName], {
        stdio: 'ignore',
        windowsHide: true,
        timeout: 4000
      });
    } catch {}
  }
}

export function stopRunningDaemonProcesses(options = {}) {
  const ctx = resolveServiceContext(options);
  const pidDirs = Array.isArray(ctx.pidDirs)
    ? ctx.pidDirs
    : getDaemonPidCandidateDirs({
        platform: ctx.platform,
        tmpDir: ctx.tmpdirImpl(),
        homeDir: ctx.homedirImpl(),
        env: ctx.env
      });
  const excludeSet = new Set(
    (Array.isArray(ctx.excludePids) ? ctx.excludePids : [])
      .map((p) => Number(p))
      .filter((p) => Number.isInteger(p) && p > 0)
  );
  const pidEntries = [];
  for (const dir of pidDirs) {
    try {
      if (!dir || !ctx.fsMod.existsSync(dir)) continue;
      for (const f of ctx.fsMod.readdirSync(dir)) {
        if (LEGACY_PID_PREFIXES.some((prefix) => f.startsWith(prefix)) && f.endsWith('.pid')) {
          const pidPath = ctx.pathMod.join(dir, f);
          let pid = NaN;
          try {
            pid = parseInt(ctx.fsMod.readFileSync(pidPath, 'utf8').trim(), 10);
          } catch {}
          pidEntries.push({ pidPath, pid });
        }
      }
    } catch {}
  }

  const targetPids = new Set();
  try {
    for (const pid of ctx.findRunningDaemonPidsImpl({
      platform: ctx.platform,
      excludePids: [...excludeSet],
      extraPatterns: LEGACY_EXTRA_PATTERNS
    })) {
      if (Number.isInteger(pid) && pid > 0 && !excludeSet.has(pid)) {
        targetPids.add(pid);
      }
    }
  } catch {}

  const pidStatusByPid = new Map();
  for (const entry of pidEntries) {
    const pid = entry.pid;
    if (!Number.isInteger(pid) || pid <= 0 || excludeSet.has(pid)) continue;
    if (targetPids.has(pid)) {
      pidStatusByPid.set(pid, 'daemon');
      continue;
    }
    if (pidStatusByPid.has(pid)) continue;
    let status = 'unknown';
    try {
      status = ctx.inspectDaemonPidStatusImpl(pid, LEGACY_EXTRA_PATTERNS, {
        platform: ctx.platform,
        excludePids: [...excludeSet],
        isAliveImpl: ctx.isPidAliveImpl
      });
    } catch {
      status = 'unknown';
    }
    pidStatusByPid.set(pid, status);
    if (status === 'daemon') {
      targetPids.add(pid);
    }
  }

  const termRes = ctx.terminateDaemonPidsImpl([...targetPids], {
    platform: ctx.platform,
    excludePids: [...excludeSet],
    isAliveImpl: ctx.isPidAliveImpl
  });
  const stillAliveSet = new Set(termRes?.stillAlive || []);

  for (const { pidPath, pid } of pidEntries) {
    if (excludeSet.has(pid)) continue;
    const isCorrupt = !Number.isInteger(pid) || pid <= 0;
    const status = pidStatusByPid.get(pid);
    const confirmedGoneOrNonDaemon =
      isCorrupt ||
      status === 'dead' ||
      status === 'other' ||
      (!stillAliveSet.has(pid) && !ctx.isPidAliveImpl(pid));
    if (confirmedGoneOrNonDaemon) {
      try {
        ctx.fsMod.unlinkSync(pidPath);
      } catch {}
    }
  }

  return Array.isArray(termRes?.stopped) ? termRes.stopped : [];
}

/**
 * Ensures older Antigravity theme daemon registrations are cleanly disabled
 * before com.antigravity.codex-theme takes over CDP management.
 */
export function cleanupLegacyServices(options = {}) {
  const ctx = resolveServiceContext(options);
  const home = ctx.homedirImpl();
  if (ctx.platform === 'darwin') {
    const uid = typeof ctx.getuidImpl === 'function' ? ctx.getuidImpl() : 501;
    const launchAgentsDir = ctx.pathMod.join(home, 'Library', 'LaunchAgents');
    for (const label of LEGACY_MAC_LABELS) {
      bootoutMacLabel(uid, label, {
        execSyncImpl: ctx.execSyncImpl,
        sleepSyncImpl: ctx.sleepSyncImpl
      });
      const plistFile = ctx.pathMod.join(launchAgentsDir, `${label}.plist`);
      try {
        if (ctx.fsMod.existsSync(plistFile)) ctx.fsMod.unlinkSync(plistFile);
      } catch {}
    }
    const legacyWrapper = ctx.pathMod.join(home, '.gemini', 'antigravity', 'scripts', 'antigravity-font-daemon.mjs');
    try {
      if (ctx.fsMod.existsSync(legacyWrapper)) ctx.fsMod.unlinkSync(legacyWrapper);
    } catch {}
  } else if (ctx.platform === 'linux') {
    try {
      ctx.execSyncImpl('systemctl --user disable --now antigravity-theme.service 2>/dev/null || true');
      const legacyUnit = ctx.pathMod.join(home, '.config', 'systemd', 'user', 'antigravity-theme.service');
      if (ctx.fsMod.existsSync(legacyUnit)) ctx.fsMod.unlinkSync(legacyUnit);
    } catch {}
  } else if (ctx.platform === 'win32') {
    const appData = ctx.env?.APPDATA || ctx.pathMod.join(home, 'AppData', 'Roaming');
    const legacyVbs = ctx.pathMod.join(
      appData,
      'Microsoft',
      'Windows',
      'Start Menu',
      'Programs',
      'Startup',
      'AntigravityThemeDaemon.vbs'
    );
    try {
      ctx.spawnSyncImpl('schtasks', ['/Delete', '/TN', 'AntigravityThemeDaemon', '/F'], {
        stdio: 'ignore',
        windowsHide: true
      });
    } catch {}
    try {
      ctx.spawnSyncImpl(
        'reg',
        ['delete', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', 'AntigravityThemeDaemon', '/f'],
        {
          stdio: 'ignore',
          windowsHide: true
        }
      );
    } catch {}
    try {
      if (ctx.fsMod.existsSync(legacyVbs)) ctx.fsMod.unlinkSync(legacyVbs);
    } catch {}
  }
}

export function isRunningInsideManagedService({
  platform = process.platform,
  env = process.env,
  argv = process.argv,
  ppid = process.ppid,
  readFileSyncImpl = fs.readFileSync,
  inspectDaemonPidStatusImpl = inspectDaemonPidStatus
} = {}) {
  if (env?.AG_FROM_DAEMON_UPDATER === '1' || (Array.isArray(argv) && argv.includes('--from-updater'))) {
    return true;
  }
  if (platform === 'darwin') {
    if (String(env?.XPC_SERVICE_NAME || '').trim() === SERVICE_IDS.macLabel) {
      return true;
    }
  } else if (platform === 'linux') {
    try {
      const cgroup = String(readFileSyncImpl('/proc/self/cgroup', 'utf8') || '');
      if (cgroup.includes(SERVICE_IDS.linuxUnit)) return true;
    } catch {}
  }
  if (Number.isInteger(ppid) && ppid > 1) {
    try {
      if (
        inspectDaemonPidStatusImpl(ppid, LEGACY_EXTRA_PATTERNS, {
          platform,
          excludePids: [process.pid],
          requireCommandLineMatch: true
        }) === 'daemon'
      ) {
        return true;
      }
    } catch {}
  }
  return false;
}

export function registerSystemService(targetDir, wrapperDaemon, options = {}) {
  const ctx = resolveServiceContext(options);
  const isManagedFn =
    options?.isRunningInsideManagedServiceImpl ||
    ctx.d.isRunningInsideManagedService ||
    isRunningInsideManagedService;
  const fromManagedService =
    options?.fromManagedService !== undefined
      ? Boolean(options.fromManagedService)
      : isManagedFn({
          platform: ctx.platform,
          env: ctx.env,
          argv: ctx.argv,
          ppid: ctx.ppid,
          readFileSyncImpl: ctx.fsMod.readFileSync,
          inspectDaemonPidStatusImpl: ctx.inspectDaemonPidStatusImpl
        });
  const cleanupLegacyServicesFn =
    options?.cleanupLegacyServicesImpl ||
    ctx.d.cleanupLegacyServices ||
    ((extra = {}) => cleanupLegacyServices({ ...options, ...extra }));
  const stopActiveSystemServiceFn =
    options?.stopActiveSystemServiceImpl ||
    ctx.d.stopActiveSystemService ||
    ((extra = {}) => stopActiveSystemService({ ...options, ...extra }));
  const stopRunningDaemonProcessesFn =
    options?.stopRunningDaemonProcessesImpl ||
    ctx.d.stopRunningDaemonProcesses ||
    ((extra = {}) => stopRunningDaemonProcesses({ ...options, ...extra }));

  const home = ctx.homedirImpl();
  const nodeExecPath = ctx.resolveStableNodeExecPathImpl();
  cleanupLegacyServicesFn();
  if (!fromManagedService) {
    stopActiveSystemServiceFn();
    stopRunningDaemonProcessesFn();
  }

  if (ctx.platform === 'darwin') {
    const launchAgentsDir = ctx.pathMod.join(home, 'Library', 'LaunchAgents');
    ctx.fsMod.mkdirSync(launchAgentsDir, { recursive: true });
    const label = SERVICE_IDS.macLabel;
    const activePlist = ctx.pathMod.join(launchAgentsDir, `${label}.plist`);

    const plistContent = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>${label}</string>
    <key>ProgramArguments</key>
    <array>
        <string>${nodeExecPath}</string>
        <string>--disable-warning=ExperimentalWarning</string>
        <string>${wrapperDaemon}</string>
    </array>
    <key>EnvironmentVariables</key>
    <dict>
        <key>PATH</key>
        <string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
    </dict>
    <key>RunAtLoad</key>
    <true/>
    <key>KeepAlive</key>
    <true/>
    <key>AbandonProcessGroup</key>
    <true/>
    <key>ThrottleInterval</key>
    <integer>2</integer>
    <key>StandardOutPath</key>
    <string>${SERVICE_IDS.macLogOut}</string>
    <key>StandardErrorPath</key>
    <string>${SERVICE_IDS.macLogErr}</string>
</dict>
</plist>
`;
    ctx.fsMod.writeFileSync(activePlist, plistContent, 'utf8');
    try {
      const uid = typeof ctx.getuidImpl === 'function' ? ctx.getuidImpl() : 501;
      let alreadyLoaded = false;
      if (fromManagedService) {
        try {
          ctx.execSyncImpl(`launchctl print gui/${uid}/${label} >/dev/null 2>&1`);
          alreadyLoaded = true;
        } catch {
          alreadyLoaded = false;
        }
      }
      if (fromManagedService && alreadyLoaded) {
        // Running inside the active LaunchAgent job (e.g., self-update from settings panel).
        // Never call `bootout` here because launchd would terminate this installer before `bootstrap`.
        // `kickstart -k` tells launchd (PID 1) to atomically restart the job with the updated code.
        const kickRes = ctx.spawnSyncImpl('launchctl', ['kickstart', '-k', `gui/${uid}/${label}`], {
          stdio: 'ignore',
          timeout: 5000
        });
        if (!kickRes?.error && kickRes?.status === 0) {
          return {
            platform: 'darwin',
            serviceFile: activePlist,
            label,
            nodeExecPath,
            restartedInPlace: true,
            runningNow: true
          };
        }
      }
      if (fromManagedService) {
        stopRunningDaemonProcessesFn();
      }
      bootoutMacLabel(uid, label, {
        execSyncImpl: ctx.execSyncImpl,
        sleepSyncImpl: ctx.sleepSyncImpl
      });
      let bootstrapped = false;
      for (let attempt = 0; attempt < 6; attempt += 1) {
        try {
          ctx.execSyncImpl(
            `launchctl bootstrap gui/${uid} "${activePlist}" 2>/dev/null || launchctl load -w "${activePlist}" 2>/dev/null`
          );
          bootstrapped = true;
          break;
        } catch {
          ctx.sleepSyncImpl(250);
        }
      }
      if (!bootstrapped) {
        ctx.warnImpl(`[WARN] LaunchAgent bootstrap failed for ${label}; trying load -w fallback`);
        ctx.execSyncImpl(`launchctl load -w "${activePlist}" || true`);
      }
      ctx.execSyncImpl(`launchctl kickstart -k gui/${uid}/${label} 2>/dev/null || true`);
    } catch {}
    return { platform: 'darwin', serviceFile: activePlist, label, nodeExecPath, runningNow: true };
  }

  if (ctx.platform === 'linux') {
    const systemdDir = ctx.pathMod.join(home, '.config', 'systemd', 'user');
    ctx.fsMod.mkdirSync(systemdDir, { recursive: true });
    const serviceFile = ctx.pathMod.join(systemdDir, SERVICE_IDS.linuxUnit);
    const unitContent = `[Unit]
Description=Antigravity Codex Theme, Localization & Telemetry Daemon
After=default.target

[Service]
ExecStart="${nodeExecPath}" --disable-warning=ExperimentalWarning "${wrapperDaemon}"
Restart=always
RestartSec=3
KillMode=process

[Install]
WantedBy=default.target
`;
    ctx.fsMod.writeFileSync(serviceFile, unitContent, 'utf8');
    try {
      if (fromManagedService) {
        // Running inside the active systemd cgroup; avoid `stop` (which kills this installer).
        // `daemon-reload` + `enable` + `restart --no-block` lets systemd atomically swap the daemon.
        ctx.execSyncImpl(
          `systemctl --user daemon-reload && systemctl --user enable ${SERVICE_IDS.linuxUnit} 2>/dev/null || true`
        );
        const restartRes = ctx.spawnSyncImpl('systemctl', ['--user', 'restart', '--no-block', SERVICE_IDS.linuxUnit], {
          stdio: 'ignore',
          timeout: 5000
        });
        if (!restartRes?.error && restartRes?.status === 0) {
          return { platform: 'linux', serviceFile, nodeExecPath, restartedInPlace: true, runningNow: true };
        }
        // Fallback for non-systemd Linux / WSL or inactive user bus: stop old daemon & spawn detached directly.
        stopRunningDaemonProcessesFn();
        let spawnedPid = null;
        try {
          const child = ctx.spawnImpl(nodeExecPath, ['--disable-warning=ExperimentalWarning', wrapperDaemon], {
            detached: true,
            stdio: 'ignore'
          });
          child.unref?.();
          spawnedPid = child.pid || null;
        } catch {}
        return {
          platform: 'linux',
          serviceFile,
          nodeExecPath,
          restartedInPlace: false,
          spawnedPid,
          runningNow: Boolean(spawnedPid)
        };
      }
      ctx.execSyncImpl(
        `systemctl --user daemon-reload && systemctl --user enable --now ${SERVICE_IDS.linuxUnit} && systemctl --user restart ${SERVICE_IDS.linuxUnit} 2>/dev/null || true`
      );
    } catch {}
    return { platform: 'linux', serviceFile, nodeExecPath, runningNow: true };
  }

  if (ctx.platform === 'win32') {
    if (fromManagedService) {
      // Avoid `schtasks /End` (which may tear down the task job object hosting this installer);
      // sweep only confirmed daemon node.exe PIDs (install.mjs is excluded and taskkill omits /T).
      stopRunningDaemonProcessesFn();
    }
    const appData = ctx.env?.APPDATA || ctx.pathMod.join(home, 'AppData', 'Roaming');
    const startupDir = ctx.pathMod.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup');
    const vbsFile = ctx.pathMod.join(startupDir, SERVICE_IDS.winVbsName);
    const localVbsFile = ctx.pathMod.join(targetDir, SERVICE_IDS.winVbsName);
    const cmd = `""${nodeExecPath}"" --disable-warning=ExperimentalWarning ""${wrapperDaemon}""`;
    const vbsContent = `\uFEFFSet WshShell = CreateObject("WScript.Shell")\r\nWshShell.Run "${cmd}", 0, False\r\n`;
    try {
      ctx.fsMod.writeFileSync(localVbsFile, vbsContent, 'utf16le');
    } catch {}

    let autostartMethod = 'none';
    let scheduledTaskStarted = false;
    try {
      const createRes = ctx.spawnSyncImpl(
        'schtasks',
        ['/Create', '/TN', SERVICE_IDS.winTaskName, '/SC', 'ONLOGON', '/TR', `wscript.exe //B //NoLogo "${localVbsFile}"`, '/F'],
        { stdio: 'ignore', windowsHide: true }
      );
      if (createRes?.status === 0) {
        autostartMethod = 'schtasks';
        try {
          if (ctx.fsMod.existsSync(vbsFile)) ctx.fsMod.unlinkSync(vbsFile);
        } catch {}
        try {
          ctx.spawnSyncImpl(
            'reg',
            ['delete', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', SERVICE_IDS.winTaskName, '/f'],
            { stdio: 'ignore', windowsHide: true }
          );
        } catch {}
        const runRes = ctx.spawnSyncImpl('schtasks', ['/Run', '/TN', SERVICE_IDS.winTaskName], {
          stdio: 'ignore',
          windowsHide: true
        });
        scheduledTaskStarted = runRes?.status === 0;
      }
    } catch {}

    if (autostartMethod === 'none') {
      try {
        const regRes = ctx.spawnSyncImpl(
          'reg',
          [
            'add',
            'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
            '/v',
            SERVICE_IDS.winTaskName,
            '/t',
            'REG_SZ',
            '/d',
            `wscript.exe //B //NoLogo "${localVbsFile}"`,
            '/f'
          ],
          { stdio: 'ignore', windowsHide: true }
        );
        if (regRes?.status === 0) {
          autostartMethod = 'registry-run';
          try {
            if (ctx.fsMod.existsSync(vbsFile)) ctx.fsMod.unlinkSync(vbsFile);
          } catch {}
        }
      } catch {}
    }

    if (autostartMethod === 'none') {
      try {
        ctx.fsMod.mkdirSync(startupDir, { recursive: true });
        ctx.fsMod.writeFileSync(vbsFile, vbsContent, 'utf16le');
        autostartMethod = 'startup-vbs';
      } catch {}
    }

    let spawnedPid = null;
    if (scheduledTaskStarted) {
      // On Windows, `schtasks /Run` can return exit code 0 even when Task Scheduler drops the run
      // under its default MultipleInstancesPolicy=IgnoreNew (e.g. during self-update from the task).
      // Verify a real daemon PID actually appeared; otherwise fall back to spawning directly.
      let confirmedAlive = false;
      for (let i = 0; i < 4; i += 1) {
        ctx.sleepSyncImpl(300);
        const livePids = ctx.findRunningDaemonPidsImpl({
          platform: 'win32',
          excludePids: [ctx.selfPid],
          extraPatterns: LEGACY_EXTRA_PATTERNS
        });
        if (livePids.length > 0) {
          confirmedAlive = true;
          break;
        }
      }
      if (!confirmedAlive) {
        scheduledTaskStarted = false;
      }
    }
    if (!scheduledTaskStarted) {
      try {
        const child = ctx.spawnImpl(nodeExecPath, ['--disable-warning=ExperimentalWarning', wrapperDaemon], {
          detached: true,
          stdio: 'ignore',
          windowsHide: true
        });
        child.unref?.();
        spawnedPid = child.pid || null;
      } catch {}
    }

    return {
      platform: 'win32',
      autostartMethod,
      serviceFile: autostartMethod === 'startup-vbs' ? vbsFile : localVbsFile,
      localVbsFile,
      scheduledTask: autostartMethod === 'schtasks' ? SERVICE_IDS.winTaskName : null,
      scheduledTaskStarted,
      spawnedPid,
      runningNow: Boolean(scheduledTaskStarted || spawnedPid)
    };
  }

  return { platform: ctx.platform, serviceFile: null };
}

export function restartSystemService(targetDir, realDaemon, wrapperDaemon, options = {}) {
  const ctx = resolveServiceContext(options);
  const stopActiveSystemServiceFn =
    options?.stopActiveSystemServiceImpl ||
    ctx.d.stopActiveSystemService ||
    ((extra = {}) => stopActiveSystemService({ ...options, ...extra }));
  const stopRunningDaemonProcessesFn =
    options?.stopRunningDaemonProcessesImpl ||
    ctx.d.stopRunningDaemonProcesses ||
    ((extra = {}) => stopRunningDaemonProcesses({ ...options, ...extra }));

  stopActiveSystemServiceFn();
  stopRunningDaemonProcessesFn();
  if (ctx.platform === 'darwin') {
    const uid = typeof ctx.getuidImpl === 'function' ? ctx.getuidImpl() : 501;
    const activePlist = ctx.pathMod.join(ctx.homedirImpl(), 'Library', 'LaunchAgents', `${SERVICE_IDS.macLabel}.plist`);
    try {
      if (ctx.fsMod.existsSync(activePlist)) {
        for (let attempt = 0; attempt < 6; attempt += 1) {
          try {
            ctx.execSyncImpl(
              `launchctl bootstrap gui/${uid} "${activePlist}" 2>/dev/null || launchctl load -w "${activePlist}" 2>/dev/null`
            );
            break;
          } catch {
            ctx.sleepSyncImpl(250);
          }
        }
      }
      ctx.execSyncImpl(`launchctl kickstart -k gui/${uid}/${SERVICE_IDS.macLabel} 2>/dev/null || true`);
    } catch {}
  } else if (ctx.platform === 'linux') {
    try {
      ctx.execSyncImpl(`systemctl --user restart ${SERVICE_IDS.linuxUnit} 2>/dev/null || true`);
    } catch {}
  } else if (ctx.platform === 'win32') {
    let restartedViaTask = false;
    try {
      const r = ctx.spawnSyncImpl('schtasks', ['/Run', '/TN', SERVICE_IDS.winTaskName], {
        stdio: 'ignore',
        windowsHide: true
      });
      restartedViaTask = r?.status === 0;
    } catch {}
    if (!restartedViaTask) {
      try {
        const child = ctx.spawnImpl(
          ctx.execPath,
          ['--disable-warning=ExperimentalWarning', ctx.fsMod.existsSync(wrapperDaemon) ? wrapperDaemon : realDaemon],
          { detached: true, stdio: 'ignore', windowsHide: true }
        );
        child.unref?.();
      } catch {}
    }
  }
}

export function uninstallSystemService(targetDir, options = {}) {
  const ctx = resolveServiceContext(options);
  const cleanupLegacyServicesFn =
    options?.cleanupLegacyServicesImpl ||
    ctx.d.cleanupLegacyServices ||
    ((extra = {}) => cleanupLegacyServices({ ...options, ...extra }));
  const stopActiveSystemServiceFn =
    options?.stopActiveSystemServiceImpl ||
    ctx.d.stopActiveSystemService ||
    ((extra = {}) => stopActiveSystemService({ ...options, ...extra }));
  const stopRunningDaemonProcessesFn =
    options?.stopRunningDaemonProcessesImpl ||
    ctx.d.stopRunningDaemonProcesses ||
    ((extra = {}) => stopRunningDaemonProcesses({ ...options, ...extra }));

  const home = ctx.homedirImpl();
  cleanupLegacyServicesFn();

  if (ctx.platform === 'darwin') {
    const uid = typeof ctx.getuidImpl === 'function' ? ctx.getuidImpl() : 501;
    const launchAgentsDir = ctx.pathMod.join(home, 'Library', 'LaunchAgents');
    bootoutMacLabel(uid, SERVICE_IDS.macLabel, {
      execSyncImpl: ctx.execSyncImpl,
      sleepSyncImpl: ctx.sleepSyncImpl
    });
    const plistFile = ctx.pathMod.join(launchAgentsDir, `${SERVICE_IDS.macLabel}.plist`);
    try {
      if (ctx.fsMod.existsSync(plistFile)) ctx.fsMod.unlinkSync(plistFile);
    } catch {}
  } else if (ctx.platform === 'linux') {
    try {
      ctx.execSyncImpl(`systemctl --user disable --now ${SERVICE_IDS.linuxUnit} 2>/dev/null || true`);
      const serviceFile = ctx.pathMod.join(home, '.config', 'systemd', 'user', SERVICE_IDS.linuxUnit);
      if (ctx.fsMod.existsSync(serviceFile)) ctx.fsMod.unlinkSync(serviceFile);
      ctx.execSyncImpl('systemctl --user daemon-reload 2>/dev/null || true');
    } catch {}
  } else if (ctx.platform === 'win32') {
    const appData = ctx.env?.APPDATA || ctx.pathMod.join(home, 'AppData', 'Roaming');
    const vbsFile = ctx.pathMod.join(
      appData,
      'Microsoft',
      'Windows',
      'Start Menu',
      'Programs',
      'Startup',
      SERVICE_IDS.winVbsName
    );
    const localVbs = ctx.pathMod.join(targetDir, SERVICE_IDS.winVbsName);
    stopActiveSystemServiceFn({ platform: 'win32' });
    try {
      ctx.spawnSyncImpl('schtasks', ['/Delete', '/TN', SERVICE_IDS.winTaskName, '/F'], {
        stdio: 'ignore',
        windowsHide: true
      });
    } catch {}
    try {
      ctx.spawnSyncImpl(
        'reg',
        ['delete', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', SERVICE_IDS.winTaskName, '/f'],
        { stdio: 'ignore', windowsHide: true }
      );
    } catch {}
    try {
      if (ctx.fsMod.existsSync(vbsFile)) ctx.fsMod.unlinkSync(vbsFile);
      if (ctx.fsMod.existsSync(localVbs)) ctx.fsMod.unlinkSync(localVbs);
    } catch {}
  }

  stopRunningDaemonProcessesFn();
}
