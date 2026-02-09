(() => {
  "use strict";

  const SCREENS = {
    HOME: "HOME",
    YEDIT: "YEDIT",
    WINDOW: "WINDOW",
    TABLE: "TABLE",
    GRAPH: "GRAPH",
    MODE: "MODE",
  };

  const WINDOW_FIELDS = ["Xmin", "Xmax", "Xscl", "Ymin", "Ymax", "Yscl", "TblStart", "DeltaTbl"];
  const EQUATION_COLORS = ["#d84c5a", "#2f6ad8", "#2f9861", "#8f53d8", "#c17b1a", "#2f7d8f"];
  const TABLE_ROWS = 12;
  const HISTORY_ENTRIES_TO_RENDER = 7;

  const FUNCTIONS = {
    sin: {
      arity: 1,
      fn: (args, ctx) => Math.sin(toRadians(args[0], ctx.mode)),
    },
    cos: {
      arity: 1,
      fn: (args, ctx) => Math.cos(toRadians(args[0], ctx.mode)),
    },
    tan: {
      arity: 1,
      fn: (args, ctx) => Math.tan(toRadians(args[0], ctx.mode)),
    },
    asin: {
      arity: 1,
      fn: (args, ctx) => fromRadians(Math.asin(args[0]), ctx.mode),
    },
    acos: {
      arity: 1,
      fn: (args, ctx) => fromRadians(Math.acos(args[0]), ctx.mode),
    },
    atan: {
      arity: 1,
      fn: (args, ctx) => fromRadians(Math.atan(args[0]), ctx.mode),
    },
    log: {
      arity: 1,
      fn: (args) => {
        if (args[0] <= 0) {
          return Number.NaN;
        }
        return Math.log10 ? Math.log10(args[0]) : Math.log(args[0]) / Math.LN10;
      },
    },
    ln: {
      arity: 1,
      fn: (args) => {
        if (args[0] <= 0) {
          return Number.NaN;
        }
        return Math.log(args[0]);
      },
    },
    sqrt: {
      arity: 1,
      fn: (args) => Math.sqrt(args[0]),
    },
    abs: {
      arity: 1,
      fn: (args) => Math.abs(args[0]),
    },
    round: {
      arity: 1,
      fn: (args) => Math.round(args[0]),
    },
    floor: {
      arity: 1,
      fn: (args) => Math.floor(args[0]),
    },
    ceil: {
      arity: 1,
      fn: (args) => Math.ceil(args[0]),
    },
    exp: {
      arity: 1,
      fn: (args) => Math.exp(args[0]),
    },
    rand: {
      arity: 0,
      fn: () => Math.random(),
    },
    npr: {
      arity: 2,
      fn: (args) => permutation(args[0], args[1]),
    },
    ncr: {
      arity: 2,
      fn: (args) => combination(args[0], args[1]),
    },
    min: {
      arity: 2,
      fn: (args) => Math.min(args[0], args[1]),
    },
    max: {
      arity: 2,
      fn: (args) => Math.max(args[0], args[1]),
    },
  };

  const OPERATOR_PRECEDENCE = {
    "!": 6,
    "%": 6,
    "^": 5,
    "u+": 4,
    "u-": 4,
    "*": 3,
    "/": 3,
    "+": 2,
    "-": 2,
  };

  const OPERATOR_ASSOCIATIVITY = {
    "!": "left",
    "%": "left",
    "^": "right",
    "u+": "right",
    "u-": "right",
    "*": "left",
    "/": "left",
    "+": "left",
    "-": "left",
  };

  const POSTFIX_OPERATORS = new Set(["!", "%"]);
  const SCREEN_LABELS = {
    [SCREENS.HOME]: "HOME",
    [SCREENS.YEDIT]: "Y=",
    [SCREENS.WINDOW]: "WINDOW",
    [SCREENS.TABLE]: "TABLE",
    [SCREENS.GRAPH]: "GRAPH",
    [SCREENS.MODE]: "MODE",
  };

  const state = {
    screen: SCREENS.HOME,
    second: false,
    mode: "DEG",
    modeCursor: 0,
    homeInput: "",
    homeCursor: 0,
    homeHistory: [],
    recallOffset: -1,
    ans: 0,
    vars: createVariableMap(),
    equations: createDefaultEquations(),
    yCursor: 0,
    yCursors: createDefaultEquations().map((equation) => equation.expr.length),
    window: {
      Xmin: -10,
      Xmax: 10,
      Xscl: 1,
      Ymin: -10,
      Ymax: 10,
      Yscl: 1,
      TblStart: -10,
      DeltaTbl: 1,
    },
    windowBuffer: {},
    windowTextCursors: {},
    windowCursor: 0,
    tableOffset: 0,
    trace: {
      enabled: false,
      x: 0,
      eqIndex: 0,
    },
    graphNeedsRedraw: true,
    statusMessage: "",
  };

  const dom = {
    appFit: null,
    modeStatus: null,
    screenStatus: null,
    messageStatus: null,
    panels: {},
    graphCanvas: null,
    graphInfo: null,
    keys: [],
  };

  let statusTimer = 0;
  let graphFrameRequest = 0;
  let viewportFitFrameRequest = 0;

  function createVariableMap() {
    const map = {};
    for (let code = 65; code <= 90; code += 1) {
      map[String.fromCharCode(code)] = 0;
    }
    return map;
  }

  function createDefaultEquations() {
    const defaults = ["sin(x)", "", "", "", "", ""];
    return defaults.map((expr, index) => ({
      expr,
      enabled: index === 0,
      color: EQUATION_COLORS[index],
      compiledSource: "",
      compiled: null,
      compileError: "",
    }));
  }

  function syncWindowBufferFromValues() {
    for (const key of WINDOW_FIELDS) {
      const value = formatNumber(state.window[key]);
      state.windowBuffer[key] = value;
      state.windowTextCursors[key] = value.length;
    }
  }

  function initDom() {
    dom.appFit = document.getElementById("app-fit");
    dom.modeStatus = document.getElementById("status-mode");
    dom.screenStatus = document.getElementById("status-screen");
    dom.messageStatus = document.getElementById("status-message");
    dom.panels = {
      [SCREENS.HOME]: document.getElementById("panel-home"),
      [SCREENS.YEDIT]: document.getElementById("panel-yedit"),
      [SCREENS.WINDOW]: document.getElementById("panel-window"),
      [SCREENS.TABLE]: document.getElementById("panel-table"),
      [SCREENS.GRAPH]: document.getElementById("panel-graph"),
      [SCREENS.MODE]: document.getElementById("panel-mode"),
    };
    dom.graphCanvas = document.getElementById("graph-canvas");
    dom.graphInfo = document.getElementById("graph-info");
    dom.keys = Array.from(document.querySelectorAll(".keypad .key"));

    for (const key of dom.keys) {
      key.dataset.baseLabel = key.textContent || "";
    }
  }

  function bindEvents() {
    for (const button of dom.keys) {
      button.addEventListener("click", () => {
        processButtonPress(button);
      });
    }

    document.addEventListener("keydown", handleKeyboardInput);
    window.addEventListener("resize", () => {
      scheduleViewportFit();
      if (state.screen === SCREENS.GRAPH) {
        requestGraphDraw();
      }
    });
    window.addEventListener("orientationchange", scheduleViewportFit);
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", scheduleViewportFit);
      window.visualViewport.addEventListener("scroll", scheduleViewportFit);
    }
  }

  function scheduleViewportFit() {
    if (viewportFitFrameRequest) {
      return;
    }
    viewportFitFrameRequest = window.requestAnimationFrame(() => {
      viewportFitFrameRequest = 0;
      applyViewportFit();
    });
  }

  function applyViewportFit() {
    if (!dom.appFit) {
      return;
    }

    dom.appFit.style.setProperty("--app-scale", "1");

    const fitRect = dom.appFit.getBoundingClientRect();
    const viewportRect = dom.appFit.parentElement
      ? dom.appFit.parentElement.getBoundingClientRect()
      : { width: window.innerWidth, height: window.innerHeight };

    if (fitRect.width <= 0 || fitRect.height <= 0 || viewportRect.width <= 0 || viewportRect.height <= 0) {
      return;
    }

    const scaleX = viewportRect.width / fitRect.width;
    const scaleY = viewportRect.height / fitRect.height;
    const scale = Math.min(1, scaleX, scaleY);
    dom.appFit.style.setProperty("--app-scale", `${scale}`);
  }

  function processButtonPress(button) {
    button.classList.add("active");
    window.setTimeout(() => button.classList.remove("active"), 120);

    const intent = resolveButtonIntent(button);
    if (!intent) {
      return;
    }

    if (intent.type === "action") {
      handleAction(intent.value);
    } else {
      handleInsert(intent.value);
    }

    if (state.second && intent.value !== "SECOND") {
      state.second = false;
    }

    render();
  }

  function resolveButtonIntent(button) {
    if (state.second) {
      if (button.dataset.altAction) {
        return { type: "action", value: button.dataset.altAction };
      }
      if (button.dataset.altInsert) {
        return { type: "insert", value: button.dataset.altInsert };
      }
    }
    if (button.dataset.action) {
      return { type: "action", value: button.dataset.action };
    }
    if (button.dataset.insert) {
      return { type: "insert", value: button.dataset.insert };
    }
    return null;
  }

  function handleKeyboardInput(event) {
    if (event.metaKey || event.ctrlKey || event.altKey) {
      return;
    }

    const key = event.key;

    if (key === "Enter") {
      event.preventDefault();
      handleAction("ENTER");
      render();
      return;
    }
    if (key === "Backspace") {
      event.preventDefault();
      handleAction("DEL");
      render();
      return;
    }
    if (key === "Delete") {
      event.preventDefault();
      handleAction("CLEAR");
      render();
      return;
    }
    if (key === "ArrowLeft" || key === "ArrowRight" || key === "ArrowUp" || key === "ArrowDown") {
      event.preventDefault();
      const map = {
        ArrowLeft: "LEFT",
        ArrowRight: "RIGHT",
        ArrowUp: "UP",
        ArrowDown: "DOWN",
      };
      handleAction(map[key]);
      render();
      return;
    }
    if (key === "Escape") {
      event.preventDefault();
      handleAction("HOME");
      render();
      return;
    }

    const quickActionMap = {
      g: "GRAPH",
      y: "YEDIT",
      w: "WINDOW",
      t: "TABLE",
      m: "MODE",
      h: "HOME",
      s: "SECOND",
      z: "ZOOM_STD",
    };
    const quick = quickActionMap[key.toLowerCase()];
    if (quick) {
      event.preventDefault();
      handleAction(quick);
      render();
      return;
    }

    if (/^[0-9]$/.test(key)) {
      event.preventDefault();
      handleInsert(key);
      render();
      return;
    }

    if ("+-*/^().,!%".includes(key)) {
      event.preventDefault();
      handleInsert(key);
      render();
      return;
    }

    if (key === "x" || key === "X") {
      event.preventDefault();
      handleInsert("x");
      render();
      return;
    }
    if (key === "p" || key === "P") {
      event.preventDefault();
      handleInsert("π");
      render();
      return;
    }

    if (/^[a-zA-Z]$/.test(key)) {
      event.preventDefault();
      handleInsert(key.toUpperCase());
      render();
    }
  }

  function handleAction(action) {
    switch (action) {
      case "SECOND":
        state.second = !state.second;
        return;
      case "HOME":
        state.screen = SCREENS.HOME;
        state.trace.enabled = false;
        return;
      case "YEDIT":
        state.screen = SCREENS.YEDIT;
        return;
      case "WINDOW":
        state.screen = SCREENS.WINDOW;
        return;
      case "TABLE":
        state.screen = SCREENS.TABLE;
        return;
      case "GRAPH":
        state.screen = SCREENS.GRAPH;
        requestGraphDraw();
        return;
      case "MODE":
        state.screen = SCREENS.MODE;
        state.modeCursor = state.mode === "DEG" ? 0 : 1;
        return;
      case "TRACE":
        toggleTrace();
        return;
      case "ZOOM_STD":
        setStandardWindow();
        return;
      case "ZOOM_IN":
        zoomGraph(0.8);
        return;
      case "ZOOM_OUT":
        zoomGraph(1.25);
        return;
      case "STO":
        handleInsert("->");
        return;
      case "DEL":
        handleDelete();
        return;
      case "CLEAR":
        handleClear();
        return;
      case "ENTER":
        handleEnter();
        return;
      case "LEFT":
      case "RIGHT":
      case "UP":
      case "DOWN":
        handleDirectional(action);
        return;
      default:
        return;
    }
  }

  function handleInsert(text) {
    if (state.screen === SCREENS.GRAPH) {
      if (text === "+") {
        zoomGraph(0.8);
      } else if (text === "-") {
        zoomGraph(1.25);
      }
      return;
    }

    if (state.screen === SCREENS.TABLE || state.screen === SCREENS.MODE) {
      return;
    }

    if (state.screen === SCREENS.HOME) {
      const next = insertAtCursor(state.homeInput, state.homeCursor, text);
      state.homeInput = next.text;
      state.homeCursor = next.cursor;
      state.recallOffset = -1;
      return;
    }

    if (state.screen === SCREENS.YEDIT) {
      insertIntoEquation(text);
      return;
    }

    if (state.screen === SCREENS.WINDOW) {
      insertIntoWindowField(text);
    }
  }

  function handleDelete() {
    if (state.screen === SCREENS.HOME) {
      const next = deleteBeforeCursor(state.homeInput, state.homeCursor);
      state.homeInput = next.text;
      state.homeCursor = next.cursor;
      state.recallOffset = -1;
      return;
    }

    if (state.screen === SCREENS.YEDIT) {
      deleteFromEquation();
      return;
    }

    if (state.screen === SCREENS.WINDOW) {
      deleteFromWindowField();
    }
  }

  function handleClear() {
    if (state.screen === SCREENS.HOME) {
      state.homeInput = "";
      state.homeCursor = 0;
      state.recallOffset = -1;
      return;
    }

    if (state.screen === SCREENS.YEDIT) {
      const equation = state.equations[state.yCursor];
      equation.expr = "";
      equation.enabled = false;
      equation.compiled = null;
      equation.compiledSource = "";
      equation.compileError = "";
      state.yCursors[state.yCursor] = 0;
      requestGraphDraw();
      return;
    }

    if (state.screen === SCREENS.WINDOW) {
      const field = WINDOW_FIELDS[state.windowCursor];
      state.windowBuffer[field] = "";
      state.windowTextCursors[field] = 0;
      return;
    }
  }

  function handleEnter() {
    if (state.screen === SCREENS.HOME) {
      executeHomeExpression();
      return;
    }

    if (state.screen === SCREENS.YEDIT) {
      const equation = state.equations[state.yCursor];
      if (!equation.expr.trim()) {
        setStatus("EMPTY Y");
        equation.enabled = false;
      } else {
        equation.enabled = !equation.enabled;
      }
      requestGraphDraw();
      return;
    }

    if (state.screen === SCREENS.WINDOW) {
      commitWindowField(WINDOW_FIELDS[state.windowCursor]);
      requestGraphDraw();
      return;
    }

    if (state.screen === SCREENS.TABLE) {
      state.screen = SCREENS.GRAPH;
      requestGraphDraw();
      return;
    }

    if (state.screen === SCREENS.MODE) {
      state.mode = state.modeCursor === 0 ? "DEG" : "RAD";
      setStatus(state.mode);
      state.screen = SCREENS.HOME;
      requestGraphDraw();
      return;
    }

    if (state.screen === SCREENS.GRAPH) {
      toggleTrace();
    }
  }

  function handleDirectional(direction) {
    if (state.screen === SCREENS.HOME) {
      handleHomeDirectional(direction);
      return;
    }
    if (state.screen === SCREENS.YEDIT) {
      handleYEditDirectional(direction);
      return;
    }
    if (state.screen === SCREENS.WINDOW) {
      handleWindowDirectional(direction);
      return;
    }
    if (state.screen === SCREENS.TABLE) {
      handleTableDirectional(direction);
      return;
    }
    if (state.screen === SCREENS.MODE) {
      handleModeDirectional(direction);
      return;
    }
    if (state.screen === SCREENS.GRAPH) {
      handleGraphDirectional(direction);
    }
  }

  function handleHomeDirectional(direction) {
    if (direction === "LEFT") {
      state.homeCursor = Math.max(0, state.homeCursor - 1);
      return;
    }
    if (direction === "RIGHT") {
      state.homeCursor = Math.min(state.homeInput.length, state.homeCursor + 1);
      return;
    }
    if (direction === "UP") {
      recallHistory(1);
      return;
    }
    if (direction === "DOWN") {
      recallHistory(-1);
    }
  }

  function handleYEditDirectional(direction) {
    if (direction === "UP") {
      state.yCursor = (state.yCursor + state.equations.length - 1) % state.equations.length;
      return;
    }
    if (direction === "DOWN") {
      state.yCursor = (state.yCursor + 1) % state.equations.length;
      return;
    }
    if (direction === "LEFT") {
      state.yCursors[state.yCursor] = Math.max(0, state.yCursors[state.yCursor] - 1);
      return;
    }
    if (direction === "RIGHT") {
      const expression = state.equations[state.yCursor].expr;
      state.yCursors[state.yCursor] = Math.min(expression.length, state.yCursors[state.yCursor] + 1);
    }
  }

  function handleWindowDirectional(direction) {
    const field = WINDOW_FIELDS[state.windowCursor];
    if (direction === "LEFT") {
      state.windowTextCursors[field] = Math.max(0, state.windowTextCursors[field] - 1);
      return;
    }
    if (direction === "RIGHT") {
      state.windowTextCursors[field] = Math.min(
        state.windowBuffer[field].length,
        state.windowTextCursors[field] + 1
      );
      return;
    }

    if (direction === "UP" || direction === "DOWN") {
      if (!commitWindowField(field)) {
        return;
      }
      if (direction === "UP") {
        state.windowCursor = (state.windowCursor + WINDOW_FIELDS.length - 1) % WINDOW_FIELDS.length;
      } else {
        state.windowCursor = (state.windowCursor + 1) % WINDOW_FIELDS.length;
      }
      return;
    }
  }

  function handleTableDirectional(direction) {
    const delta = direction === "UP" ? -1 : direction === "DOWN" ? 1 : 0;
    if (!delta) {
      return;
    }
    state.tableOffset += delta;
  }

  function handleModeDirectional(direction) {
    if (direction === "UP" || direction === "DOWN") {
      state.modeCursor = state.modeCursor === 0 ? 1 : 0;
    }
  }

  function handleGraphDirectional(direction) {
    if (state.trace.enabled) {
      const enabled = getEnabledEquationIndices();
      if (enabled.length === 0) {
        state.trace.enabled = false;
        return;
      }

      const range = state.window.Xmax - state.window.Xmin;
      const step = range / 100 || 0.1;
      if (direction === "LEFT") {
        state.trace.x = clamp(state.trace.x - step, state.window.Xmin, state.window.Xmax);
      } else if (direction === "RIGHT") {
        state.trace.x = clamp(state.trace.x + step, state.window.Xmin, state.window.Xmax);
      } else if (direction === "UP") {
        cycleTraceEquation(-1);
      } else if (direction === "DOWN") {
        cycleTraceEquation(1);
      }
      requestGraphDraw();
      return;
    }

    if (direction === "LEFT") {
      panGraph(-0.1, 0);
      return;
    }
    if (direction === "RIGHT") {
      panGraph(0.1, 0);
      return;
    }
    if (direction === "UP") {
      panGraph(0, 0.1);
      return;
    }
    if (direction === "DOWN") {
      panGraph(0, -0.1);
      return;
    }
  }

  function recallHistory(direction) {
    if (state.homeHistory.length === 0) {
      return;
    }

    if (direction > 0) {
      state.recallOffset = Math.min(state.homeHistory.length - 1, state.recallOffset + 1);
      const item = state.homeHistory[state.homeHistory.length - 1 - state.recallOffset];
      if (item) {
        state.homeInput = item.expr;
        state.homeCursor = item.expr.length;
      }
      return;
    }

    if (state.recallOffset <= 0) {
      state.recallOffset = -1;
      state.homeInput = "";
      state.homeCursor = 0;
      return;
    }

    state.recallOffset -= 1;
    const item = state.homeHistory[state.homeHistory.length - 1 - state.recallOffset];
    if (item) {
      state.homeInput = item.expr;
      state.homeCursor = item.expr.length;
    }
  }

  function executeHomeExpression() {
    const raw = state.homeInput.trim();
    if (!raw) {
      return;
    }

    try {
      let resultLine = "";

      const storeParts = parseStoreExpression(raw);
      if (storeParts) {
        const value = evaluateExpression(storeParts.expression, createEvalContext(0));
        state.vars[storeParts.target] = value;
        state.ans = value;
        resultLine = `${storeParts.target}=${formatNumber(value)}`;
      } else {
        const value = evaluateExpression(raw, createEvalContext(0));
        state.ans = value;
        resultLine = formatNumber(value);
      }

      appendHistory(raw, resultLine);
      state.homeInput = "";
      state.homeCursor = 0;
      state.recallOffset = -1;
      setStatus("OK");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Math error";
      appendHistory(raw, `ERR: ${message}`);
      state.homeInput = "";
      state.homeCursor = 0;
      state.recallOffset = -1;
      setStatus(message.toUpperCase());
    }
  }

  function appendHistory(expr, result) {
    state.homeHistory.push({ expr, result });
    if (state.homeHistory.length > 80) {
      state.homeHistory.shift();
    }
  }

  function parseStoreExpression(raw) {
    const arrowMatch = raw.match(/^(.*?)(?:->|→)\s*([A-Za-z])$/);
    if (!arrowMatch) {
      return null;
    }

    const expression = arrowMatch[1].trim();
    const target = arrowMatch[2].toUpperCase();
    if (!expression) {
      throw new Error("Store needs value");
    }
    return { expression, target };
  }

  function insertIntoEquation(text) {
    const equation = state.equations[state.yCursor];
    const next = insertAtCursor(equation.expr, state.yCursors[state.yCursor], text);
    equation.expr = next.text;
    equation.compiled = null;
    equation.compiledSource = "";
    equation.compileError = "";
    state.yCursors[state.yCursor] = next.cursor;
    if (equation.expr.trim()) {
      equation.enabled = true;
    }
    requestGraphDraw();
  }

  function deleteFromEquation() {
    const equation = state.equations[state.yCursor];
    const next = deleteBeforeCursor(equation.expr, state.yCursors[state.yCursor]);
    equation.expr = next.text;
    state.yCursors[state.yCursor] = next.cursor;
    equation.compiled = null;
    equation.compiledSource = "";
    equation.compileError = "";
    if (!equation.expr.trim()) {
      equation.enabled = false;
    }
    requestGraphDraw();
  }

  function insertIntoWindowField(text) {
    if (!/^[0-9eE+\-.]$/.test(text)) {
      return;
    }
    const field = WINDOW_FIELDS[state.windowCursor];
    const next = insertAtCursor(state.windowBuffer[field], state.windowTextCursors[field], text);
    state.windowBuffer[field] = next.text;
    state.windowTextCursors[field] = next.cursor;
  }

  function deleteFromWindowField() {
    const field = WINDOW_FIELDS[state.windowCursor];
    const next = deleteBeforeCursor(state.windowBuffer[field], state.windowTextCursors[field]);
    state.windowBuffer[field] = next.text;
    state.windowTextCursors[field] = next.cursor;
  }

  function commitWindowField(field) {
    const raw = state.windowBuffer[field].trim();
    if (!raw) {
      setStatus("EMPTY FIELD");
      return false;
    }

    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      setStatus("BAD NUMBER");
      return false;
    }

    if ((field === "Xscl" || field === "Yscl" || field === "DeltaTbl") && parsed <= 0) {
      setStatus(`${field}>0`);
      return false;
    }

    const previous = state.window[field];
    state.window[field] = parsed;

    if (state.window.Xmax <= state.window.Xmin || state.window.Ymax <= state.window.Ymin) {
      state.window[field] = previous;
      setStatus("BAD RANGE");
      return false;
    }

    state.windowBuffer[field] = formatNumber(parsed);
    state.windowTextCursors[field] = state.windowBuffer[field].length;

    if (state.trace.x < state.window.Xmin || state.trace.x > state.window.Xmax) {
      state.trace.x = clamp(state.trace.x, state.window.Xmin, state.window.Xmax);
    }

    requestGraphDraw();
    return true;
  }

  function toggleTrace() {
    if (state.screen !== SCREENS.GRAPH) {
      state.screen = SCREENS.GRAPH;
    }
    const enabled = getEnabledEquationIndices();
    if (enabled.length === 0) {
      state.trace.enabled = false;
      setStatus("NO Y FUNCTIONS");
      return;
    }
    state.trace.enabled = !state.trace.enabled;
    if (state.trace.enabled) {
      state.trace.eqIndex = enabled.includes(state.trace.eqIndex) ? state.trace.eqIndex : enabled[0];
      state.trace.x = clamp(state.trace.x, state.window.Xmin, state.window.Xmax);
    }
    requestGraphDraw();
  }

  function cycleTraceEquation(direction) {
    const enabled = getEnabledEquationIndices();
    if (enabled.length === 0) {
      return;
    }
    const current = enabled.indexOf(state.trace.eqIndex);
    const from = current >= 0 ? current : 0;
    const next = (from + direction + enabled.length) % enabled.length;
    state.trace.eqIndex = enabled[next];
  }

  function getEnabledEquationIndices() {
    const indices = [];
    for (let i = 0; i < state.equations.length; i += 1) {
      const equation = state.equations[i];
      if (equation.enabled && equation.expr.trim()) {
        indices.push(i);
      }
    }
    return indices;
  }

  function setStandardWindow() {
    state.window.Xmin = -10;
    state.window.Xmax = 10;
    state.window.Xscl = 1;
    state.window.Ymin = -10;
    state.window.Ymax = 10;
    state.window.Yscl = 1;
    state.window.TblStart = -10;
    state.window.DeltaTbl = 1;
    syncWindowBufferFromValues();
    state.trace.x = 0;
    requestGraphDraw();
    setStatus("ZOOM STD");
  }

  function panGraph(dxPercent, dyPercent) {
    const xRange = state.window.Xmax - state.window.Xmin;
    const yRange = state.window.Ymax - state.window.Ymin;
    const dx = xRange * dxPercent;
    const dy = yRange * dyPercent;

    state.window.Xmin += dx;
    state.window.Xmax += dx;
    state.window.Ymin += dy;
    state.window.Ymax += dy;

    syncWindowBufferFromValues();
    requestGraphDraw();
  }

  function zoomGraph(scale) {
    const xCenter = (state.window.Xmax + state.window.Xmin) / 2;
    const yCenter = (state.window.Ymax + state.window.Ymin) / 2;
    const halfX = ((state.window.Xmax - state.window.Xmin) / 2) * scale;
    const halfY = ((state.window.Ymax - state.window.Ymin) / 2) * scale;

    if (!Number.isFinite(halfX) || !Number.isFinite(halfY) || halfX <= 1e-12 || halfY <= 1e-12) {
      return;
    }

    state.window.Xmin = xCenter - halfX;
    state.window.Xmax = xCenter + halfX;
    state.window.Ymin = yCenter - halfY;
    state.window.Ymax = yCenter + halfY;
    syncWindowBufferFromValues();
    requestGraphDraw();
  }

  function setStatus(text, durationMs = 1700) {
    state.statusMessage = text;
    window.clearTimeout(statusTimer);
    statusTimer = window.setTimeout(() => {
      state.statusMessage = "";
      renderStatusLine();
    }, durationMs);
  }

  function render() {
    renderStatusLine();
    renderSecondLabels();
    renderPanels();
    renderPanelContents();
    scheduleViewportFit();
  }

  function renderStatusLine() {
    dom.modeStatus.textContent = state.second ? `${state.mode} 2ND` : state.mode;
    dom.screenStatus.textContent = SCREEN_LABELS[state.screen] || state.screen;
    dom.messageStatus.textContent = state.statusMessage;
  }

  function renderSecondLabels() {
    for (const button of dom.keys) {
      const alternate = button.dataset.altInsert || button.dataset.altAction;
      if (!alternate) {
        continue;
      }
      if (state.second) {
        button.textContent = keyLabelFromIntent(alternate);
      } else {
        button.textContent = button.dataset.baseLabel || button.textContent;
      }
    }

    const secondButton = dom.keys.find((key) => key.dataset.action === "SECOND");
    if (secondButton) {
      secondButton.classList.toggle("active", state.second);
    }
  }

  function keyLabelFromIntent(intent) {
    if (intent === "ZOOM_IN") {
      return "ZOOM+";
    }
    if (intent === "ZOOM_OUT") {
      return "ZOOM-";
    }
    const map = {
      "asin(": "asin",
      "acos(": "acos",
      "atan(": "atan",
      "10^(": "10^x",
      "exp(": "e^x",
      "nCr(": "nCr",
    };
    return map[intent] || intent.replace(/\($/, "");
  }

  function renderPanels() {
    for (const [screen, panel] of Object.entries(dom.panels)) {
      panel.classList.toggle("active", screen === state.screen);
    }
  }

  function renderPanelContents() {
    renderHomePanel();
    renderYEditPanel();
    renderWindowPanel();
    renderTablePanel();
    renderModePanel();
    if (state.screen === SCREENS.GRAPH) {
      requestGraphDraw();
    }
  }

  function renderHomePanel() {
    const panel = dom.panels[SCREENS.HOME];
    const lines = [];
    const recentHistory = state.homeHistory.slice(-HISTORY_ENTRIES_TO_RENDER);

    for (const item of recentHistory) {
      lines.push(`<div class="lcd-line expr">${escapeHtml(item.expr)}</div>`);
      lines.push(`<div class="lcd-line res">${escapeHtml(item.result)}</div>`);
    }
    lines.push(`<div class="lcd-line expr">${textWithCursorHtml(state.homeInput, state.homeCursor)}</div>`);

    panel.innerHTML = lines.join("");
  }

  function renderYEditPanel() {
    const panel = dom.panels[SCREENS.YEDIT];
    const rows = [];
    for (let index = 0; index < state.equations.length; index += 1) {
      const equation = state.equations[index];
      const selected = index === state.yCursor ? " selected" : "";
      const marker = equation.enabled ? "[ON]" : "[OFF]";
      const expression = index === state.yCursor
        ? textWithCursorHtml(equation.expr, state.yCursors[index])
        : escapeHtml(equation.expr);
      rows.push(
        `<div class="y-row${selected}">
          <span class="prefix">${marker} Y${index + 1}=</span>
          <span>${expression || "&nbsp;"}</span>
        </div>`
      );
      if (equation.compileError && equation.enabled) {
        rows.push(`<div class="lcd-line res">ERR Y${index + 1}: ${escapeHtml(equation.compileError)}</div>`);
      }
    }
    panel.innerHTML = rows.join("");
  }

  function renderWindowPanel() {
    const panel = dom.panels[SCREENS.WINDOW];
    const rows = [];
    for (let index = 0; index < WINDOW_FIELDS.length; index += 1) {
      const field = WINDOW_FIELDS[index];
      const selected = index === state.windowCursor ? " selected" : "";
      const value = index === state.windowCursor
        ? textWithCursorHtml(state.windowBuffer[field], state.windowTextCursors[field])
        : escapeHtml(state.windowBuffer[field]);
      rows.push(
        `<div class="window-row${selected}">
          <span class="prefix">${field}:</span>
          <span>${value || "&nbsp;"}</span>
        </div>`
      );
    }
    panel.innerHTML = rows.join("");
  }

  function renderTablePanel() {
    const panel = dom.panels[SCREENS.TABLE];
    const active = getEnabledEquationIndices().slice(0, 2);
    const columns = 1 + active.length;
    const rows = [];

    rows.push(`<div class="head">x</div>`);
    for (const index of active) {
      rows.push(`<div class="head">y${index + 1}</div>`);
    }

    const delta = state.window.DeltaTbl;
    const start = state.window.TblStart + state.tableOffset * delta;
    for (let row = 0; row < TABLE_ROWS; row += 1) {
      const x = start + row * delta;
      rows.push(`<div>${formatNumber(x)}</div>`);
      for (const index of active) {
        const value = evaluateEquationByIndex(index, x);
        rows.push(`<div>${Number.isFinite(value) ? formatNumber(value) : "undef"}</div>`);
      }
    }

    panel.innerHTML = `<div class="table-grid" style="grid-template-columns:repeat(${columns}, minmax(0, 1fr));">${rows.join(
      ""
    )}</div>`;
  }

  function renderModePanel() {
    const panel = dom.panels[SCREENS.MODE];
    const degreeRow = `<div class="mode-row${state.modeCursor === 0 ? " selected" : ""}">
      <span class="prefix">${state.mode === "DEG" ? "[X]" : "[ ]"}</span><span>Degree</span></div>`;
    const radianRow = `<div class="mode-row${state.modeCursor === 1 ? " selected" : ""}">
      <span class="prefix">${state.mode === "RAD" ? "[X]" : "[ ]"}</span><span>Radian</span></div>`;
    panel.innerHTML = `${degreeRow}${radianRow}<div class="lcd-line res">Use UP/DOWN then ENTER</div>`;
  }

  function requestGraphDraw() {
    state.graphNeedsRedraw = true;
    if (state.screen !== SCREENS.GRAPH) {
      return;
    }
    if (graphFrameRequest) {
      return;
    }
    graphFrameRequest = window.requestAnimationFrame(() => {
      graphFrameRequest = 0;
      drawGraph();
    });
  }

  function drawGraph() {
    if (!state.graphNeedsRedraw) {
      return;
    }
    state.graphNeedsRedraw = false;

    const canvas = dom.graphCanvas;
    const context = canvas.getContext("2d");
    if (!context) {
      return;
    }

    const rect = canvas.getBoundingClientRect();
    const cssWidth = Math.max(1, rect.width);
    const cssHeight = Math.max(1, rect.height);
    const dpr = window.devicePixelRatio || 1;
    const pixelWidth = Math.max(1, Math.floor(cssWidth * dpr));
    const pixelHeight = Math.max(1, Math.floor(cssHeight * dpr));

    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, cssWidth, cssHeight);

    const xMin = state.window.Xmin;
    const xMax = state.window.Xmax;
    const yMin = state.window.Ymin;
    const yMax = state.window.Ymax;

    const xRange = xMax - xMin;
    const yRange = yMax - yMin;
    if (xRange <= 0 || yRange <= 0 || !Number.isFinite(xRange) || !Number.isFinite(yRange)) {
      dom.graphInfo.textContent = "Invalid window";
      return;
    }

    const xToPx = (value) => ((value - xMin) / xRange) * cssWidth;
    const yToPx = (value) => cssHeight - ((value - yMin) / yRange) * cssHeight;
    const pxToX = (pixel) => xMin + (pixel / cssWidth) * xRange;

    drawGrid(context, cssWidth, cssHeight, xToPx, yToPx);
    drawAxes(context, cssWidth, cssHeight, xToPx, yToPx);

    const evalContext = createEvalContext(0);
    for (let index = 0; index < state.equations.length; index += 1) {
      const equation = state.equations[index];
      if (!equation.enabled || !equation.expr.trim()) {
        continue;
      }

      const compiled = getCompiledEquation(equation);
      if (!compiled) {
        continue;
      }

      context.strokeStyle = equation.color;
      context.lineWidth = 1.75;
      context.beginPath();
      let penDown = false;
      let previousY = 0;

      for (let px = 0; px <= Math.ceil(cssWidth); px += 1) {
        const x = pxToX(px);
        let y;
        try {
          evalContext.x = x;
          y = evaluateCompiled(compiled, evalContext);
        } catch (error) {
          y = Number.NaN;
        }

        if (!Number.isFinite(y) || Math.abs(y) > 1e10) {
          penDown = false;
          continue;
        }

        const py = yToPx(y);
        if (!Number.isFinite(py)) {
          penDown = false;
          continue;
        }

        if (!penDown || Math.abs(py - previousY) > cssHeight * 3) {
          context.moveTo(px, py);
          penDown = true;
        } else {
          context.lineTo(px, py);
        }
        previousY = py;
      }
      context.stroke();
    }

    drawTraceOverlay(context, cssWidth, cssHeight, xToPx, yToPx);
    renderGraphInfo();
  }

  function drawGrid(context, width, height, xToPx, yToPx) {
    const xStep = state.window.Xscl > 0 ? state.window.Xscl : 1;
    const yStep = state.window.Yscl > 0 ? state.window.Yscl : 1;

    context.save();
    context.strokeStyle = "rgba(40, 73, 42, 0.26)";
    context.lineWidth = 0.8;

    const firstX = Math.ceil(state.window.Xmin / xStep) * xStep;
    for (let value = firstX; value <= state.window.Xmax + 1e-9; value += xStep) {
      const x = xToPx(value);
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, height);
      context.stroke();
    }

    const firstY = Math.ceil(state.window.Ymin / yStep) * yStep;
    for (let value = firstY; value <= state.window.Ymax + 1e-9; value += yStep) {
      const y = yToPx(value);
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(width, y);
      context.stroke();
    }
    context.restore();
  }

  function drawAxes(context, width, height, xToPx, yToPx) {
    context.save();
    context.strokeStyle = "rgba(24, 52, 27, 0.92)";
    context.lineWidth = 1.2;

    if (state.window.Xmin <= 0 && state.window.Xmax >= 0) {
      const x = xToPx(0);
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, height);
      context.stroke();
    }
    if (state.window.Ymin <= 0 && state.window.Ymax >= 0) {
      const y = yToPx(0);
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(width, y);
      context.stroke();
    }
    context.restore();
  }

  function drawTraceOverlay(context, width, height, xToPx, yToPx) {
    if (!state.trace.enabled) {
      return;
    }

    const enabled = getEnabledEquationIndices();
    if (enabled.length === 0) {
      state.trace.enabled = false;
      return;
    }

    if (!enabled.includes(state.trace.eqIndex)) {
      state.trace.eqIndex = enabled[0];
    }
    state.trace.x = clamp(state.trace.x, state.window.Xmin, state.window.Xmax);

    const equation = state.equations[state.trace.eqIndex];
    const compiled = getCompiledEquation(equation);
    if (!compiled) {
      return;
    }

    const evalContext = createEvalContext(state.trace.x);
    let y = Number.NaN;
    try {
      y = evaluateCompiled(compiled, evalContext);
    } catch (error) {
      y = Number.NaN;
    }

    const xPixel = xToPx(state.trace.x);

    context.save();
    context.setLineDash([4, 4]);
    context.strokeStyle = "rgba(23, 48, 24, 0.6)";
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(xPixel, 0);
    context.lineTo(xPixel, height);
    context.stroke();
    context.setLineDash([]);

    if (Number.isFinite(y)) {
      const yPixel = yToPx(y);
      context.strokeStyle = "rgba(23, 48, 24, 0.45)";
      context.beginPath();
      context.moveTo(0, yPixel);
      context.lineTo(width, yPixel);
      context.stroke();

      context.fillStyle = equation.color;
      context.beginPath();
      context.arc(xPixel, yPixel, 3.2, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }

  function renderGraphInfo() {
    if (!state.trace.enabled) {
      dom.graphInfo.textContent = `X:[${formatNumber(state.window.Xmin)}, ${formatNumber(
        state.window.Xmax
      )}]  Y:[${formatNumber(state.window.Ymin)}, ${formatNumber(state.window.Ymax)}]`;
      return;
    }

    const equation = state.equations[state.trace.eqIndex];
    const value = evaluateEquationByIndex(state.trace.eqIndex, state.trace.x);
    const yText = Number.isFinite(value) ? formatNumber(value) : "undef";
    dom.graphInfo.textContent = `TRACE  X=${formatNumber(state.trace.x)}  Y${state.trace.eqIndex + 1}=${yText}  ${
      equation.enabled ? "" : "(OFF)"
    }`;
  }

  function evaluateEquationByIndex(index, x) {
    const equation = state.equations[index];
    if (!equation || !equation.expr.trim()) {
      return Number.NaN;
    }
    const compiled = getCompiledEquation(equation);
    if (!compiled) {
      return Number.NaN;
    }
    try {
      return evaluateCompiled(compiled, createEvalContext(x));
    } catch (error) {
      return Number.NaN;
    }
  }

  function getCompiledEquation(equation) {
    const source = equation.expr.trim();
    if (!source) {
      equation.compileError = "";
      equation.compiled = null;
      equation.compiledSource = "";
      return null;
    }
    if (equation.compiled && equation.compiledSource === source) {
      return equation.compiled;
    }
    try {
      equation.compiled = compileExpression(source);
      equation.compiledSource = source;
      equation.compileError = "";
      return equation.compiled;
    } catch (error) {
      equation.compiled = null;
      equation.compiledSource = source;
      equation.compileError = error instanceof Error ? error.message : "Parse error";
      return null;
    }
  }

  function createEvalContext(x) {
    return {
      x,
      ans: state.ans,
      vars: state.vars,
      mode: state.mode,
    };
  }

  function evaluateExpression(expression, context) {
    const compiled = compileExpression(expression);
    return evaluateCompiled(compiled, context);
  }

  function compileExpression(expression) {
    const trimmed = expression.trim();
    if (!trimmed) {
      throw new Error("Empty input");
    }
    const tokens = tokenize(trimmed);
    const rpn = toRpn(tokens);
    if (rpn.length === 0) {
      throw new Error("Invalid input");
    }
    return rpn;
  }

  function evaluateCompiled(rpn, context) {
    const stack = [];
    for (const token of rpn) {
      if (token.type === "number" || token.type === "constant") {
        stack.push(token.value);
        continue;
      }

      if (token.type === "variable") {
        stack.push(resolveVariable(token.name, context));
        continue;
      }

      if (token.type === "operator") {
        applyOperator(stack, token.op);
        continue;
      }

      if (token.type === "function") {
        const def = FUNCTIONS[token.name];
        if (!def) {
          throw new Error(`Unknown function: ${token.name}`);
        }
        if (stack.length < def.arity) {
          throw new Error("Missing argument");
        }
        const args = stack.splice(stack.length - def.arity, def.arity);
        const value = def.fn(args, context);
        if (Number.isNaN(value)) {
          throw new Error("Math error");
        }
        stack.push(value);
      }
    }

    if (stack.length !== 1) {
      throw new Error("Syntax error");
    }

    const result = stack[0];
    if (Number.isNaN(result)) {
      throw new Error("Math error");
    }
    return result;
  }

  function resolveVariable(name, context) {
    if (name === "x") {
      return context.x;
    }
    if (name === "ans") {
      return context.ans;
    }
    if (/^[A-Z]$/.test(name)) {
      return context.vars[name] ?? 0;
    }
    throw new Error(`Unknown variable ${name}`);
  }

  function applyOperator(stack, operator) {
    if (operator === "u+" || operator === "u-") {
      if (stack.length < 1) {
        throw new Error("Missing value");
      }
      const value = stack.pop();
      stack.push(operator === "u+" ? value : -value);
      return;
    }

    if (operator === "!" || operator === "%") {
      if (stack.length < 1) {
        throw new Error("Missing value");
      }
      const value = stack.pop();
      if (operator === "!") {
        stack.push(factorial(value));
      } else {
        stack.push(value / 100);
      }
      return;
    }

    if (stack.length < 2) {
      throw new Error("Missing value");
    }

    const right = stack.pop();
    const left = stack.pop();

    switch (operator) {
      case "+":
        stack.push(left + right);
        return;
      case "-":
        stack.push(left - right);
        return;
      case "*":
        stack.push(left * right);
        return;
      case "/":
        stack.push(left / right);
        return;
      case "^":
        stack.push(left ** right);
        return;
      default:
        throw new Error(`Bad operator ${operator}`);
    }
  }

  function tokenize(expression) {
    const normalized = expression
      .replace(/×/g, "*")
      .replace(/÷/g, "/")
      .replace(/−/g, "-")
      .replace(/π/g, "pi")
      .replace(/√/g, "sqrt");

    const tokens = [];
    let index = 0;
    while (index < normalized.length) {
      const char = normalized[index];

      if (/\s/.test(char)) {
        index += 1;
        continue;
      }

      if (isNumberStart(normalized, index)) {
        const { token, nextIndex } = readNumberToken(normalized, index);
        tokens.push(token);
        index = nextIndex;
        continue;
      }

      if (/[A-Za-z]/.test(char)) {
        const { token, nextIndex } = readIdentifierToken(normalized, index);
        tokens.push(token);
        index = nextIndex;
        continue;
      }

      if (char === "(" || char === ")") {
        tokens.push({ type: "paren", value: char });
        index += 1;
        continue;
      }
      if (char === ",") {
        tokens.push({ type: "comma" });
        index += 1;
        continue;
      }
      if ("+-*/^!%".includes(char)) {
        tokens.push({ type: "operator", op: char });
        index += 1;
        continue;
      }

      throw new Error(`Unexpected '${char}'`);
    }

    return insertImplicitMultiplication(tokens);
  }

  function isNumberStart(text, index) {
    const char = text[index];
    if (/[0-9]/.test(char)) {
      return true;
    }
    if (char === ".") {
      return /[0-9]/.test(text[index + 1] || "");
    }
    return false;
  }

  function readNumberToken(text, start) {
    let index = start;
    let sawDot = false;

    while (index < text.length) {
      const char = text[index];
      if (char === ".") {
        if (sawDot) {
          break;
        }
        sawDot = true;
        index += 1;
        continue;
      }
      if (!/[0-9]/.test(char)) {
        break;
      }
      index += 1;
    }

    if (text[index] === "e" || text[index] === "E") {
      const sign = text[index + 1];
      let exponentStart = index + 1;
      if (sign === "+" || sign === "-") {
        exponentStart += 1;
      }
      if (/[0-9]/.test(text[exponentStart] || "")) {
        index = exponentStart + 1;
        while (index < text.length && /[0-9]/.test(text[index])) {
          index += 1;
        }
      }
    }

    const raw = text.slice(start, index);
    const value = Number(raw);
    if (!Number.isFinite(value)) {
      throw new Error("Bad number");
    }
    return { token: { type: "number", value }, nextIndex: index };
  }

  function readIdentifierToken(text, start) {
    let index = start + 1;
    while (index < text.length && /[A-Za-z]/.test(text[index])) {
      index += 1;
    }

    const raw = text.slice(start, index);
    const lower = raw.toLowerCase();

    if (FUNCTIONS[lower]) {
      return { token: { type: "function", name: lower }, nextIndex: index };
    }
    if (lower === "ans") {
      return { token: { type: "variable", name: "ans" }, nextIndex: index };
    }
    if (lower === "x") {
      return { token: { type: "variable", name: "x" }, nextIndex: index };
    }
    if (lower === "pi") {
      return { token: { type: "constant", value: Math.PI }, nextIndex: index };
    }
    if (lower === "e") {
      return { token: { type: "constant", value: Math.E }, nextIndex: index };
    }
    if (raw.length === 1) {
      return { token: { type: "variable", name: raw.toUpperCase() }, nextIndex: index };
    }

    throw new Error(`Unknown token ${raw}`);
  }

  function insertImplicitMultiplication(tokens) {
    const output = [];
    for (const token of tokens) {
      if (output.length > 0) {
        const previous = output[output.length - 1];
        if (needsImplicitMultiply(previous, token)) {
          output.push({ type: "operator", op: "*" });
        }
      }
      output.push(token);
    }
    return output;
  }

  function needsImplicitMultiply(previous, current) {
    return endsTerm(previous) && startsTerm(current);
  }

  function endsTerm(token) {
    if (!token) {
      return false;
    }
    if (token.type === "number" || token.type === "variable" || token.type === "constant") {
      return true;
    }
    if (token.type === "paren" && token.value === ")") {
      return true;
    }
    return token.type === "operator" && POSTFIX_OPERATORS.has(token.op);
  }

  function startsTerm(token) {
    if (!token) {
      return false;
    }
    if (token.type === "number" || token.type === "variable" || token.type === "constant") {
      return true;
    }
    if (token.type === "function") {
      return true;
    }
    return token.type === "paren" && token.value === "(";
  }

  function toRpn(tokens) {
    const output = [];
    const stack = [];
    let previous = null;

    for (const token of tokens) {
      if (token.type === "number" || token.type === "variable" || token.type === "constant") {
        output.push(token);
        previous = token;
        continue;
      }

      if (token.type === "function") {
        stack.push(token);
        previous = token;
        continue;
      }

      if (token.type === "comma") {
        while (stack.length > 0) {
          const top = stack[stack.length - 1];
          if (top.type === "paren" && top.value === "(") {
            break;
          }
          output.push(stack.pop());
        }
        if (stack.length === 0) {
          throw new Error("Misplaced comma");
        }
        previous = token;
        continue;
      }

      if (token.type === "operator") {
        let op = token.op;
        const unarySpot =
          previous === null ||
          previous.type === "comma" ||
          (previous.type === "paren" && previous.value === "(") ||
          (previous.type === "operator" && !POSTFIX_OPERATORS.has(previous.op));

        if ((op === "+" || op === "-") && unarySpot) {
          op = op === "+" ? "u+" : "u-";
        }
        if ((op === "!" || op === "%") && unarySpot) {
          throw new Error("Missing left value");
        }

        while (stack.length > 0) {
          const top = stack[stack.length - 1];
          if (top.type !== "operator") {
            break;
          }
          if (!shouldPopOperator(op, top.op)) {
            break;
          }
          output.push(stack.pop());
        }
        const currentToken = { type: "operator", op };
        stack.push(currentToken);
        previous = currentToken;
        continue;
      }

      if (token.type === "paren" && token.value === "(") {
        stack.push(token);
        previous = token;
        continue;
      }

      if (token.type === "paren" && token.value === ")") {
        let foundOpen = false;
        while (stack.length > 0) {
          const top = stack.pop();
          if (top.type === "paren" && top.value === "(") {
            foundOpen = true;
            break;
          }
          output.push(top);
        }
        if (!foundOpen) {
          throw new Error("Missing '('");
        }
        if (stack.length > 0 && stack[stack.length - 1].type === "function") {
          output.push(stack.pop());
        }
        previous = token;
      }
    }

    while (stack.length > 0) {
      const top = stack.pop();
      if (top.type === "paren") {
        throw new Error("Missing ')'");
      }
      output.push(top);
    }

    return output;
  }

  function shouldPopOperator(current, top) {
    const currentPrec = OPERATOR_PRECEDENCE[current];
    const topPrec = OPERATOR_PRECEDENCE[top];
    if (currentPrec == null || topPrec == null) {
      throw new Error("Operator error");
    }
    if (OPERATOR_ASSOCIATIVITY[current] === "left") {
      return currentPrec <= topPrec;
    }
    return currentPrec < topPrec;
  }

  function toRadians(value, mode) {
    if (mode === "DEG") {
      return (value * Math.PI) / 180;
    }
    return value;
  }

  function fromRadians(value, mode) {
    if (mode === "DEG") {
      return (value * 180) / Math.PI;
    }
    return value;
  }

  function factorial(value) {
    if (!Number.isFinite(value) || value < 0 || Math.floor(value) !== value) {
      throw new Error("Factorial domain");
    }
    if (value > 170) {
      return Number.POSITIVE_INFINITY;
    }
    let result = 1;
    for (let i = 2; i <= value; i += 1) {
      result *= i;
    }
    return result;
  }

  function permutation(n, r) {
    if (!Number.isFinite(n) || !Number.isFinite(r)) {
      return Number.NaN;
    }
    if (n < 0 || r < 0 || Math.floor(n) !== n || Math.floor(r) !== r || r > n) {
      return Number.NaN;
    }
    let result = 1;
    for (let i = 0; i < r; i += 1) {
      result *= n - i;
    }
    return result;
  }

  function combination(n, r) {
    if (!Number.isFinite(n) || !Number.isFinite(r)) {
      return Number.NaN;
    }
    if (n < 0 || r < 0 || Math.floor(n) !== n || Math.floor(r) !== r || r > n) {
      return Number.NaN;
    }
    const k = Math.min(r, n - r);
    let numerator = 1;
    let denominator = 1;
    for (let i = 1; i <= k; i += 1) {
      numerator *= n - (k - i);
      denominator *= i;
    }
    return numerator / denominator;
  }

  function insertAtCursor(source, cursor, text) {
    const position = clamp(cursor, 0, source.length);
    return {
      text: `${source.slice(0, position)}${text}${source.slice(position)}`,
      cursor: position + text.length,
    };
  }

  function deleteBeforeCursor(source, cursor) {
    if (cursor <= 0) {
      return { text: source, cursor: 0 };
    }
    return {
      text: `${source.slice(0, cursor - 1)}${source.slice(cursor)}`,
      cursor: cursor - 1,
    };
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function escapeHtml(value) {
    return value
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function textWithCursorHtml(text, cursor) {
    const safeText = text || "";
    const position = clamp(cursor, 0, safeText.length);
    const before = escapeHtml(safeText.slice(0, position));
    const current = safeText[position] ? escapeHtml(safeText[position]) : "&nbsp;";
    const after = escapeHtml(safeText.slice(position + 1));
    return `${before}<span class="cursor">${current}</span>${after}`;
  }

  function formatNumber(value) {
    if (!Number.isFinite(value)) {
      if (Number.isNaN(value)) {
        return "NaN";
      }
      return value > 0 ? "Infinity" : "-Infinity";
    }

    const rounded = Math.abs(value) < 1e-14 ? 0 : value;
    const absolute = Math.abs(rounded);

    if (absolute !== 0 && (absolute >= 1e10 || absolute < 1e-7)) {
      return rounded.toExponential(6).replace(/\.?0+e/, "e");
    }

    const fixed = Number(rounded.toPrecision(10));
    return `${fixed}`;
  }

  function initialize() {
    syncWindowBufferFromValues();
    initDom();
    bindEvents();
    render();
    scheduleViewportFit();
    window.setTimeout(scheduleViewportFit, 0);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        scheduleViewportFit();
        if (state.screen === SCREENS.GRAPH) {
          requestGraphDraw();
        }
      });
    }
  }

  initialize();
})();
