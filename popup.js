const ext = typeof browser !== 'undefined' ? browser : chrome;

document.addEventListener('DOMContentLoaded', () => {
  const apiKeyInput = document.getElementById('apiKey');
  const toggleKeyVisBtn = document.getElementById('toggleKeyVis');
  const modelNameInput = document.getElementById('modelName');
  const toggleKeyInput = document.getElementById('toggleKey');
  const hintOpacityInput = document.getElementById('hintOpacity');
  const opacityVal = document.getElementById('opacityVal');
  const autoFallbackCheckbox = document.getElementById('autoFallback');
  const saveBtn = document.getElementById('saveBtn');
  const solveNowBtn = document.getElementById('solveNowBtn');
  const statusMsg = document.getElementById('statusMsg');
  const rpmBadge = document.getElementById('rpmBadge');
  const kbdDisplay = document.getElementById('kbdDisplay');

  ext.storage.local
    .get(['geminiApiKey', 'geminiModel', 'toggleKey', 'hintOpacity', 'autoFallbackOn404'])
    .then((data) => {
      if (data && data.geminiApiKey) {
        apiKeyInput.value = data.geminiApiKey;
      }
      if (data && data.geminiModel) {
        modelNameInput.value = data.geminiModel;
      } else {
        modelNameInput.value = 'gemini-2.5-flash';
      }
      if (data && data.toggleKey) {
        toggleKeyInput.value = data.toggleKey;
        kbdDisplay.textContent = data.toggleKey;
      }
      if (data && data.hintOpacity !== undefined) {
        const pct = Math.min(100, Math.max(2, Number(data.hintOpacity) || 20));
        hintOpacityInput.value = String(pct);
        opacityVal.textContent = `${pct}%`;
      }
      if (data) {
        autoFallbackCheckbox.checked = data.autoFallbackOn404 !== false;
      }
    })
    .catch(() => {});

  toggleKeyVisBtn.addEventListener('click', () => {
    if (apiKeyInput.type === 'password') {
      apiKeyInput.type = 'text';
      toggleKeyVisBtn.textContent = 'Hide';
    } else {
      apiKeyInput.type = 'password';
      toggleKeyVisBtn.textContent = 'Show';
    }
  });

  toggleKeyInput.addEventListener('input', () => {
    const val = toggleKeyInput.value || '`';
    kbdDisplay.textContent = val;
  });

  hintOpacityInput.addEventListener('input', () => {
    const pct = Number(hintOpacityInput.value) || 20;
    opacityVal.textContent = `${pct}%`;
    ext.storage.local.set({ hintOpacity: pct }).catch(() => {});
    ext.tabs
      .query({ active: true, currentWindow: true })
      .then((tabs) => {
        const activeTab = tabs && tabs[0];
        if (activeTab && activeTab.id) {
          ext.tabs.sendMessage(activeTab.id, { type: 'SET_OPACITY', hintOpacity: pct }).catch(() => {});
        }
      })
      .catch(() => {});
  });

  saveBtn.addEventListener('click', () => {
    const geminiApiKey = apiKeyInput.value.trim();
    const geminiModel = modelNameInput.value.trim() || 'gemini-2.5-flash';
    const toggleKey = toggleKeyInput.value || '`';
    const hintOpacity = Number(hintOpacityInput.value) || 20;
    const autoFallbackOn404 = autoFallbackCheckbox.checked;

    ext.storage.local
      .set({
        geminiApiKey,
        geminiModel,
        toggleKey,
        hintOpacity,
        autoFallbackOn404
      })
      .then(() => {
        statusMsg.classList.remove('error');
        statusMsg.textContent = geminiApiKey ? 'Saved' : 'Saved (no API key)';
        setTimeout(() => {
          statusMsg.textContent = '';
        }, 2000);
      })
      .catch(() => {});
  });

  solveNowBtn.addEventListener('click', () => {
    ext.tabs
      .query({ active: true, currentWindow: true })
      .then((tabs) => {
        const activeTab = tabs && tabs[0];
        if (!activeTab || !activeTab.id) {
          statusMsg.textContent = 'Open Blooket or Kahoot';
          return;
        }
        return ext.tabs.sendMessage(activeTab.id, { type: 'SOLVE_FROM_POPUP' });
      })
      .then(() => {
        statusMsg.textContent = 'Solving...';
        setTimeout(() => {
          statusMsg.textContent = '';
        }, 1500);
      })
      .catch(() => {
        statusMsg.textContent = 'Reload the quiz tab';
      });
  });

  function refreshRateLimitStatus() {
    ext.runtime
      .sendMessage({ type: 'GET_RATE_LIMIT_STATUS' })
      .then((res) => {
        if (!res || !res.ok) return;
        const qSuffix = res.queueLength > 0 ? ` (${res.queueLength})` : '';
        rpmBadge.textContent = `${res.usedInLastMinute} / ${res.maxRpm} RPM${qSuffix}`;
      })
      .catch(() => {});
  }

  refreshRateLimitStatus();
  setInterval(refreshRateLimitStatus, 1500);
});
