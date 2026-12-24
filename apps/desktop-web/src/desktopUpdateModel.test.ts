import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { aboutRow, updateErrorText, buildViewModel, nextIncompatibleAction, pickReleaseNotes, INCOMPATIBLE_RECHECK_MS, type DesktopUpdateState } from './desktopUpdateModel.ts';

const base: DesktopUpdateState = {
  supported: true, status: 'downloaded', currentVersion: '0.1.2', newVersion: '0.1.3', notes: null,
  progress: { downloaded: 0, total: null }, runningTerminals: 0, autoUpdate: true, shouldPrompt: true, lastError: null, lastErrorKind: null,
};

describe('pickReleaseNotes', () => {
  const body = '## 中文\r\n- 修复崩溃\r\n\r\n## English\r\n- Fix crash\r\n';
  it('按界面语言取对应段落（含 CRLF）', () => {
    assert.equal(pickReleaseNotes(body, true), '- 修复崩溃');
    assert.equal(pickReleaseNotes(body, false), '- Fix crash');
  });
  it('没有标题或目标段为空时给全文', () => {
    assert.equal(pickReleaseNotes('- plain\n', true), '- plain');
    assert.equal(pickReleaseNotes('## 中文\n\n## English\n- only en\n', true), '## 中文\n\n## English\n- only en');
  });
});

describe('buildViewModel', () => {
  it('不支持时不显示任何 UI', () => {
    const vm = buildViewModel({ ...base, supported: false }, false);
    assert.equal(vm.showDialog, false);
    assert.equal(vm.badge, false);
  });
  it('已下载且未提示过 -> 弹窗，可推迟', () => {
    const vm = buildViewModel(base, false);
    assert.equal(vm.showDialog, true);
    assert.equal(vm.canPostpone, true);
  });
  it('已提示过 -> 不弹，但保留徽标', () => {
    const vm = buildViewModel({ ...base, shouldPrompt: false }, false);
    assert.equal(vm.showDialog, false);
    assert.equal(vm.badge, true);
  });
  it('incompatible 时无以后再说，无视已提示，并给手动下载', () => {
    const vm = buildViewModel({ ...base, shouldPrompt: false }, true);
    assert.equal(vm.showDialog, true);
    assert.equal(vm.canPostpone, false);
    assert.equal(vm.showManualDownload, true);
  });
  it('运行中终端数透传', () => {
    assert.equal(buildViewModel({ ...base, runningTerminals: 3 }, false).interruptCount, 3);
  });
});

describe('nextIncompatibleAction', () => {
  it('available 时下载，即使自动更新关闭', () => {
    assert.equal(nextIncompatibleAction({ ...base, status: 'available', autoUpdate: false }, 0, 1), 'download');
  });
  it('首次立即检查', () => {
    assert.equal(nextIncompatibleAction({ ...base, status: 'idle' }, null, 0), 'check');
  });
  it('无新版本时重试间隔不低于 5 分钟', () => {
    const s = { ...base, status: 'idle' as const };
    assert.equal(nextIncompatibleAction(s, 0, INCOMPATIBLE_RECHECK_MS - 1), 'none');
    assert.equal(nextIncompatibleAction(s, 0, INCOMPATIBLE_RECHECK_MS), 'check');
  });
  it('下载中不打断', () => {
    assert.equal(nextIncompatibleAction({ ...base, status: 'downloading' }, null, 0), 'none');
  });
});

describe('updateErrorText', () => {
  it('已知类别给出可操作的说明，不暴露英文原始错误', () => {
    const s = { lastError: 'check[manual] error: error sending request', lastErrorKind: 'timeout' };
    assert.match(updateErrorText(s, true)!, /超时/);
    assert.match(updateErrorText(s, false)!, /did not respond/);
  });
  it('界面包回滚给出说明，不暴露英文原始错误', () => {
    const s = { lastError: 'front-end 1.0.2 was rolled back: it did not become ready in time', lastErrorKind: 'web_rollback' };
    assert.match(updateErrorText(s, true)!, /自动恢复/);
    assert.match(updateErrorText(s, false)!, /rolled back automatically/);
  });
  it('未知类别保留原文；无错误返回 null', () => {
    assert.equal(updateErrorText({ lastError: 'boom', lastErrorKind: 'unknown' }, true), 'boom');
    assert.equal(updateErrorText({ lastError: null, lastErrorKind: null }, true), null);
  });
});

describe('aboutRow', () => {
  it('空闲：未检查无说明，检查后显示最新；都可再次检查', () => {
    assert.deepEqual(aboutRow({ ...base, status: 'idle' }, false), { hint: null, button: 'check' });
    assert.equal(aboutRow({ ...base, status: 'idle' }, true).hint?.[1], 'You’re up to date');
  });
  it('每个状态只给一个主操作；进行中无操作', () => {
    assert.equal(aboutRow({ ...base, status: 'available' }, false).button, 'download');
    assert.equal(aboutRow(base, false).button, 'restart');
    assert.equal(aboutRow({ ...base, status: 'downloading' }, false).button, null);
    assert.equal(aboutRow({ ...base, status: 'failed' }, false).button, 'check');
  });
});
