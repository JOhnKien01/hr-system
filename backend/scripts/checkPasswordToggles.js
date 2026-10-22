// Drives the real Reset Password page in a headless browser:
// types into both fields, clicks each visibility toggle, and checks that
//   - the two toggles are independent
//   - the typed values survive the toggle
//   - the buttons do not submit anything
//
// Usage: node scripts/checkPasswordToggles.js
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9333;
const URL = 'http://localhost:5173/reset-password?token=' + 'a'.repeat(64);
const profile = path.join(require('node:os').tmpdir(), 'opencode', 'edge-cdp');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function findTarget() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const targets = await res.json();
      // Any page target will do - the script navigates it itself.
      const page = targets.find((t) => t.type === 'page');
      if (page) return page;
    } catch { /* not up yet */ }
    await sleep(250);
  }
  throw new Error('no debuggable page target found');
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    let id = 0;
    const pending = new Map();
    ws.onopen = () => resolve({
      send(method, params = {}) {
        return new Promise((res, rej) => {
          const msgId = ++id;
          pending.set(msgId, { res, rej });
          ws.send(JSON.stringify({ id: msgId, method, params }));
        });
      },
      close: () => ws.close(),
    });
    ws.onerror = reject;
    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message));
        else res(msg.result);
      }
    };
  });
}

(async () => {
  const edge = spawn(EDGE, [
    '--headless=new', '--disable-gpu', '--no-first-run',
    `--user-data-dir=${profile}`,
    `--remote-debugging-port=${PORT}`,
    'about:blank',
  ], { stdio: 'ignore' });

  let failures = 0;
  const check = (name, ok, extra = '') => {
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ' ' + extra}`);
    if (!ok) failures += 1;
  };

  try {
    const target = await findTarget();
    const cdp = await connect(target.webSocketDebuggerUrl);
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    await cdp.send('Page.navigate', { url: URL });
    await sleep(3500);

    const evaluate = async (expression) => {
      const result = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.text + ' ' + JSON.stringify(result.exceptionDetails.exception || {}));
      return result.result.value;
    };

    // Type real values into both fields (React state), then read the DOM.
    await evaluate(`(() => {
      const setValue = (el, value) => {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setter.call(el, value);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      };
      const inputs = document.querySelectorAll('.reset-input');
      setValue(inputs[0], 'BrandNew1!');
      setValue(inputs[1], 'BrandNew1!');
      return inputs.length;
    })()`);
    await sleep(400);

    const initial = await evaluate(`(() => {
      const inputs = document.querySelectorAll('.reset-input');
      const toggles = document.querySelectorAll('.reset-password-toggle');
      return {
        count: inputs.length,
        toggles: toggles.length,
        types: [...inputs].map(i => i.type),
        values: [...inputs].map(i => i.value),
        labels: [...toggles].map(t => t.getAttribute('aria-label')),
        buttonTypes: [...toggles].map(t => t.getAttribute('type')),
      };
    })()`);

    check('both password fields render', initial.count === 2, JSON.stringify(initial));
    check('both fields start masked', initial.types.join(',') === 'password,password', JSON.stringify(initial.types));
    check('each field has its own toggle', initial.toggles === 2, JSON.stringify(initial));
    check('the toggles are type="button" (they cannot submit)', initial.buttonTypes.join(',') === 'button,button', JSON.stringify(initial.buttonTypes));
    check('the toggles are labelled "Show password"', initial.labels.join(',') === 'Show password,Show password', JSON.stringify(initial.labels));

    // Click the FIRST toggle only.
    await evaluate(`document.querySelectorAll('.reset-password-toggle')[0].click()`);
    await sleep(400);
    const afterFirst = await evaluate(`(() => {
      const inputs = document.querySelectorAll('.reset-input');
      const toggles = document.querySelectorAll('.reset-password-toggle');
      return {
        types: [...inputs].map(i => i.type),
        values: [...inputs].map(i => i.value),
        labels: [...toggles].map(t => t.getAttribute('aria-label')),
      };
    })()`);

    check('the first toggle reveals only the first field', afterFirst.types.join(',') === 'text,password', JSON.stringify(afterFirst.types));
    check('the first toggle is labelled "Hide password"', afterFirst.labels[0] === 'Hide password', JSON.stringify(afterFirst.labels));
    check('the second toggle is unaffected', afterFirst.labels[1] === 'Show password', JSON.stringify(afterFirst.labels));
    check('the values are preserved', afterFirst.values.join('|') === 'BrandNew1!|BrandNew1!', JSON.stringify(afterFirst.values));

    // Click the SECOND toggle only.
    await evaluate(`document.querySelectorAll('.reset-password-toggle')[1].click()`);
    await sleep(400);
    const afterSecond = await evaluate(`(() => {
      const inputs = document.querySelectorAll('.reset-input');
      const toggles = document.querySelectorAll('.reset-password-toggle');
      return {
        types: [...inputs].map(i => i.type),
        values: [...inputs].map(i => i.value),
        labels: [...toggles].map(t => t.getAttribute('aria-label')),
      };
    })()`);

    check('the second toggle reveals the second field', afterSecond.types.join(',') === 'text,text', JSON.stringify(afterSecond.types));
    check('both toggles are now labelled "Hide password"', afterSecond.labels.join(',') === 'Hide password,Hide password', JSON.stringify(afterSecond.labels));
    check('the values are still preserved', afterSecond.values.join('|') === 'BrandNew1!|BrandNew1!', JSON.stringify(afterSecond.values));

    // Clicking again hides them again.
    await evaluate(`document.querySelectorAll('.reset-password-toggle')[0].click()`);
    await sleep(400);
    const afterHide = await evaluate(`(() => {
      const inputs = document.querySelectorAll('.reset-input');
      return { types: [...inputs].map(i => i.type), values: [...inputs].map(i => i.value) };
    })()`);
    check('clicking again hides the field again', afterHide.types.join(',') === 'password,text', JSON.stringify(afterHide.types));
    check('the values survive hiding too', afterHide.values.join('|') === 'BrandNew1!|BrandNew1!', JSON.stringify(afterHide.values));

    cdp.close();
  } catch (err) {
    failures += 1;
    console.error('check failed:', err.message);
  } finally {
    edge.kill();
  }

  console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})();
