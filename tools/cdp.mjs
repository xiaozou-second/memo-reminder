// 通过 Chrome DevTools Protocol 操作模拟器里的 WebView（仅开发调试用）
const endpoint = process.argv[2] || "http://127.0.0.1:9333/json/list";
let expression = process.argv[3] || "document.title";

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

async function main() {
  if (expression === "-") expression = await readStdin();
  const response = await fetch(endpoint);
  const targets = await response.json();
  const target = targets.find((item) => item.type === "page");
  if (!target) throw new Error("no page target found");
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  const pending = new Map();
  let nextId = 1;
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const resolve = pending.get(message.id);
      pending.delete(message.id);
      resolve(message);
    }
  });
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  function send(method, params) {
    const id = nextId++;
    return new Promise((resolve) => {
      pending.set(id, resolve);
      socket.send(JSON.stringify({ id: id, method: method, params: params || {} }));
    });
  }
  const reply = await send("Runtime.evaluate", {
    expression: expression,
    awaitPromise: true,
    returnByValue: true,
  });
  const outcome = reply.result || {};
  const exception = outcome.exceptionDetails ? outcome.exceptionDetails.exception.description : null;
  const value = outcome.result ? outcome.result.value : null;
  console.log(JSON.stringify({ ok: !exception, value: value, exception: exception }, null, 2));
  socket.close();
}

main().catch((error) => {
  console.error(String(error));
  process.exit(1);
});
