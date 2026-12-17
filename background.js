const ext = typeof browser !== 'undefined' ? browser : chrome;

const PRIMARY_MODEL = 'gemini-2.5-flash';
const FALLBACK_MODELS = [
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
  'gemini-flash-lite-latest'
];

const RATE_LIMIT = {
  MAX_RPM: 15,
  WINDOW_MS: 60 * 1000,
  MIN_INTERVAL_MS: 2000
};

let requestTimestamps = [];
let requestQueue = [];
let isProcessingQueue = false;
let resolvedFallbackModel = null;

async function loadTimestamps() {
  try {
    const data = await ext.storage.local.get(['requestTimestamps']);
    const now = Date.now();
    if (Array.isArray(data.requestTimestamps)) {
      requestTimestamps = data.requestTimestamps.filter(
        (ts) => now - ts < RATE_LIMIT.WINDOW_MS
      );
    }
  } catch (_) {}
}

async function saveTimestamps() {
  const now = Date.now();
  requestTimestamps = requestTimestamps.filter(
    (ts) => now - ts < RATE_LIMIT.WINDOW_MS
  );
  try {
    await ext.storage.local.set({ requestTimestamps });
  } catch (_) {}
}

function getWaitTimeMs() {
  const now = Date.now();
  requestTimestamps = requestTimestamps.filter(
    (ts) => now - ts < RATE_LIMIT.WINDOW_MS
  );

  let waitMs = 0;

  if (requestTimestamps.length >= RATE_LIMIT.MAX_RPM) {
    const oldestInWindow = requestTimestamps[0];
    const windowWait = oldestInWindow + RATE_LIMIT.WINDOW_MS - now + 100;
    waitMs = Math.max(waitMs, windowWait);
  }

  if (requestTimestamps.length > 0) {
    const mostRecent = requestTimestamps[requestTimestamps.length - 1];
    const intervalWait = mostRecent + RATE_LIMIT.MIN_INTERVAL_MS - now;
    waitMs = Math.max(waitMs, intervalWait);
  }

  return Math.max(0, waitMs);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function enqueueTask(taskFn) {
  return new Promise((resolve, reject) => {
    requestQueue.push({ taskFn, resolve, reject });
    processQueue();
  });
}

async function processQueue() {
  if (isProcessingQueue) return;
  isProcessingQueue = true;

  await loadTimestamps();

  while (requestQueue.length > 0) {
    const item = requestQueue[0];
    const waitMs = getWaitTimeMs();
    if (waitMs > 0) {
      await sleep(waitMs);
    }

    requestQueue.shift();
    requestTimestamps.push(Date.now());
    await saveTimestamps();

    try {
      const result = await item.taskFn();
      item.resolve(result);
    } catch (err) {
      item.reject(err);
    }
  }

  isProcessingQueue = false;
}

async function callGeminiModel(apiKey, modelName, prompt) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    modelName
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 200,
        responseMimeType: 'application/json'
      }
    })
  });

  if (!response.ok) {
    const errText = await response.text();
    const err = new Error(`Gemini API (${response.status}): ${errText.slice(0, 140)}`);
    err.status = response.status;
    throw err;
  }

  const data = await response.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!text) {
    throw new Error('Empty response from Gemini.');
  }
  return text;
}

function parseGeminiJson(rawText, fallbackAnswerCount) {
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();

  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === 'object') {
      return {
        type: parsed.type === 'order' ? 'order' : 'choice',
        correctIndices: Array.isArray(parsed.correctIndices) ? parsed.correctIndices : [],
        orderedIndices: Array.isArray(parsed.orderedIndices) ? parsed.orderedIndices : [],
        answerText: typeof parsed.answerText === 'string' ? parsed.answerText : ''
      };
    }
  } catch (_) {}

  return {
    type: 'choice',
    correctIndices: fallbackAnswerCount === 0 ? [] : [],
    orderedIndices: [],
    answerText: rawText
  };
}

async function askGemini(question, answers, hintType) {
  const settings = await ext.storage.local.get([
    'geminiApiKey',
    'geminiModel',
    'autoFallbackOn404'
  ]);

  const apiKey = (settings.geminiApiKey || '').trim();
  if (!apiKey) {
    throw new Error('Missing Gemini API key. Open extension icon to set it.');
  }

  const configuredModel = (settings.geminiModel || PRIMARY_MODEL).trim();
  const autoFallback = settings.autoFallbackOn404 !== false;

  const formattedAnswers =
    answers && answers.length > 0
      ? answers.map((a, i) => `[${i}] ${a}`).join('\n')
      : '(No choices extracted — provide answerText directly.)';

  const prompt = [
    'You are a fast quiz assistant for Kahoot, self-hosted Kahoot, and Blooket.',
    'Analyze the question and the indexed items.',
    'Determine if this is:',
    '1) "choice": select one or more correct answers from the choices.',
    '2) "order": arrange/sort all items into the correct sequence (e.g. chronological, smallest-to-largest, step-by-step).',
    hintType === 'order' ? 'Hint: The page UI looks like an ordering/sorting question.' : '',
    '',
    'Return ONLY valid JSON with this exact schema:',
    '{',
    '  "type": "choice" | "order",',
    '  "correctIndices": [number],',
    '  "orderedIndices": [number],',
    '  "answerText": "short text of the answer"',
    '}',
    '',
    'Rules:',
    '- For "choice": put the 0-based indices of the right answers in "correctIndices", leave "orderedIndices" empty.',
    '- For "order": put ALL 0-based item indices in their correct 1st-to-last sequence in "orderedIndices" (e.g. [2, 0, 3, 1] means item [2] is 1st, [0] is 2nd, etc.), leave "correctIndices" empty.',
    '',
    `Question: ${question}`,
    '',
    'Items:',
    formattedAnswers
  ]
    .filter(Boolean)
    .join('\n');

  const modelsToTry = [resolvedFallbackModel || configuredModel];
  if (autoFallback) {
    for (const m of FALLBACK_MODELS) {
      if (!modelsToTry.includes(m)) modelsToTry.push(m);
    }
  }

  let lastErr;
  for (const model of modelsToTry) {
    try {
      const raw = await callGeminiModel(apiKey, model, prompt);
      if (model !== configuredModel) {
        resolvedFallbackModel = model;
      }
      return parseGeminiJson(raw, answers ? answers.length : 0);
    } catch (err) {
      lastErr = err;
      if (err.status !== 404 || !autoFallback) {
        throw err;
      }
    }
  }

  throw lastErr || new Error('All Gemini models failed.');
}

ext.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === 'GET_RATE_LIMIT_STATUS') {
    const now = Date.now();
    requestTimestamps = requestTimestamps.filter(
      (ts) => now - ts < RATE_LIMIT.WINDOW_MS
    );
    sendResponse({
      ok: true,
      usedInLastMinute: requestTimestamps.length,
      maxRpm: RATE_LIMIT.MAX_RPM,
      queueLength: requestQueue.length
    });
    return false;
  }

  if (message.type === 'ASK_GEMINI') {
    enqueueTask(() => askGemini(message.question, message.answers, message.hintType))
      .then((result) => sendResponse({ ok: true, result }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  return false;
});
